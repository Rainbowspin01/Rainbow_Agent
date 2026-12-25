import 'dotenv/config'
import { streamText, type ModelMessage } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createMockModel } from './mock-model.ts'
import { createInterface } from 'node:readline'

const qwen = createOpenAI({
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: process.env.DASHSCOPE_API_KEY,
})

const model = process.env.DASHSCOPE_API_KEY ? qwen.chat('qwen4-max') : createMockModel()

const rl = createInterface({
    input: process.stdin,  // 从标准输入读取
    output: process.stdout, // 输出到标准输出
})

const messages: ModelMessage[] = []


function ask() {
    rl.question('\nYou: ', async (input) => {
        const trimmed = input.trim()
        if (!trimmed || trimmed === 'exit') {
            rl.close()
            return
        }
        messages.push({ role: 'user', content: trimmed })
        const result = streamText({
            messages,
            system:'你是一个Rainbow Agent，一个擅长编程的AI助手。如果用户输入不够清晰，你会反问用户的具体意思，而不是瞎猜',
            model: model as any,
        })
        process.stdout.write('Assistant: ')
        let fullResponse = ''
        for await (const chunk of result.textStream) {
            process.stdout.write(chunk)
            fullResponse += chunk
        }
        console.log()
        messages.push({ role: 'assistant', content: fullResponse })
        ask()
    })
}
ask()