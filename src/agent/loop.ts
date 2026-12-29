import { streamText, type ModelMessage } from 'ai'
import { detect, recordCall, recordResult, resetHistory } from './loop-detection.ts'
import { sleep, calculateDelay, isRetryable } from './retry.ts'
import { ToolRegistry } from '../tools/tool-registry.ts'

const MAX_STEPS = 50 //最大循环次数
const MAX_RETRIES = 3 //最大重试次数

export interface BudgetState {
    used: number
    limit: number
}

export async function agentloop(model: any, registry: ToolRegistry, messages: ModelMessage[], system: string,budget:BudgetState) {
    let step = 0  //当前循环次数
    resetHistory()

    while (step < MAX_STEPS) {
        step++
        console.log(`当前循环次数：${step}`)
        // const result = streamText({
        //     messages,
        //     system,
        //     model: model as any,
        //     tools,
        //     maxRetries: 0,
        // })

        let hasToolCall = false
        let fullText = ''
        let shouldBreak = false
        let lastToolCall: { name: string, input: unknown } | null = null
        let stepResponse: Awaited<ReturnType<typeof streamText>['response']>
        let stepUsage:any

        //步骤重试机制
        for (let attempt = 1; ; attempt++) {
            try {
                const result = streamText({
                    messages,
                    system,
                    model: model as any,
                    tools: registry.toAISDKFormat(),  //保证每个工具都符合AISDK格式
                    maxRetries: 0,
                })
                for await (const part of result.fullStream) {
                    switch (part.type) {
                        case 'text-delta':  //模型没有调用工具
                            process.stdout.write(part.text)
                            fullText += part.text
                            break;
                        case 'tool-call':  //模型调用了工具
                            console.log(`\n [调用：${part.toolName}(${JSON.stringify(part.input)})]`)
                            hasToolCall = true
                            lastToolCall = { name: part.toolName, input: part.input }
                            const detection = detect(part.toolName, part.input)
                            if (detection.stuck) {  // 死循环了
                                console.log(` ${detection.message}`)
                                if (detection.level === 'breaker') {
                                    shouldBreak = true
                                } else {
                                    messages.push({
                                        role: 'user',
                                        content: `[系统提醒：]${detection.message}`,
                                    })
                                }
                            }
                            recordCall(part.toolName, part.input) // 记录工具调用

                            break;
                        case 'tool-result':  //工具返回了结果
                            console.log(`\n [返回：${JSON.stringify(part.output)}]`)
                            if (lastToolCall) {
                                recordResult(lastToolCall.name, lastToolCall.input, part.output) // 记录工具返回结果
                            }
                            break;
                    }
                }
                stepResponse = await result.response //等待模型返回完整结果
                stepUsage = await result.usage    //模型返回内容自带的token消耗信息
                break
            } catch (error) {
                if (attempt > MAX_RETRIES || !isRetryable(error)) throw error
                const delay = calculateDelay(attempt)
                console.log(`\n[重试]第${attempt}次失败，延迟${delay}ms]`)
                await sleep(delay)
                hasToolCall = false
                fullText = ''
                shouldBreak = false
                lastToolCall = null
            }
        }

        if (shouldBreak) {
            console.log('\n[已触发死循环，Agent已退出循环]')
            break
        }
        //拿到这一步完整结果，追加到messages中
        const stepMessage = stepResponse
        messages.push(...stepMessage.messages)

        //Token预算追踪：budget 由调用方持有，每一轮循环要持续累计
        const inp = typeof stepUsage?.inputTokens === 'number' ? stepUsage.inputTokens : (stepUsage?.inputTokens?.total ?? 0)
        const out = typeof stepUsage?.outputTokens === 'number' ? stepUsage.outputTokens : (stepUsage?.outputTokens?.total ?? 0)
        budget.used += inp + out
        const pct = Math.round(budget.used / budget.limit * 100)
        console.log(`\n [Token]已使用${budget.used}/${budget.limit}，${pct}%`)
        if (budget.used >= budget.limit) {
            console.log(`\n[已超过最大token预算${budget.limit}，强制停止]`)
            break
        }


        //退出条件：模型不再需要调用工具
        if (!hasToolCall) {
            if (fullText) console.log()
            break
        }

        //如果还有工具调用，继续下一次循环
        console.log('模型还在工作，继续下一次循环')
    }
    if (step >= MAX_STEPS) {
        console.log('\n[已超过最大循环次数，退出循环]')
    }
}