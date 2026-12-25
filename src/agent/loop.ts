import { streamText, type ModelMessage } from 'ai'

const MAX_STEPS = 10 //最大循环次数

export async function agentloop(model:any,tools:any,messages:ModelMessage[],system:string){
    let step = 0  //当前循环次数
    while(step < MAX_STEPS){
        step++
        console.log(`当前循环次数：${step}`)
        const result = streamText({
            messages,
            system,
            model: model as any,
            tools,
        })

        let hasToolCall = false
        let fullText = ''
        for await (const part of result.fullStream) {
            switch (part.type) {
                case 'text-delta':  //模型没有调用工具
                    process.stdout.write(part.text)
                    fullText += part.text
                    break;
                case 'tool-call':  //模型调用了工具
                    console.log(`\n [调用：${part.toolName}(${JSON.stringify(part.input)})]`)
                    hasToolCall = true
                    break;
                case 'tool-result':  //工具返回了结果
                    console.log(`\n [返回：${JSON.stringify(part.output)}]`)
                    break;
            }
        }
        //拿到这一步完整结果，追加到messages中
        const stepMessage = await result.response
        messages.push(...stepMessage.messages)

        //退出条件：模型不再需要调用工具
        if(!hasToolCall){
            if(fullText)console.log()
            break
        }
        //如果还有工具调用，继续下一次循环
        console.log('模型还在工作，继续下一次循环')
    }
    if(step >= MAX_STEPS){
        console.log('\n[已超过最大循环次数，退出循环]')
    }
}