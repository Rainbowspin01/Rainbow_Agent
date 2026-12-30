import 'dotenv/config'
import { type ModelMessage } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createMockModel } from './mock-model.ts'
import { createInterface } from 'node:readline'
import { agentloop,type BudgetState } from './agent/loop.ts'
import { ToolRegistry } from './tools/tool-registry.ts'
import { allTools } from './tools/file-tools.ts'
import { bashTool } from './tools/shell-tools.ts'
import { webFetchTool,pickSearchTool } from './tools/web-search.ts'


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
// const tools = { get_weather: weatherTool }
const SYSTEM = '你是一个Rainbow Agent，一个擅长编程的AI助手。需要查询信息时，主动调用工具，不要编造数据。如果用户输入不够清晰，你会反问用户的具体意思，而不是瞎猜'
const budget:BudgetState = { used: 0, limit: 100000 }

const registry = new ToolRegistry()
registry.register(...allTools,bashTool,webFetchTool,pickSearchTool())
console.log(`已注册${registry.getAll().length}个工具`)


function ask() {
    rl.question('\nYou: ', async (input) => {
        const trimmed = input.trim()
        if (!trimmed || trimmed === 'exit') {
            rl.close()
            return
        }
        messages.push({ role: 'user', content: trimmed })
        try {
            await agentloop(model,registry,messages,SYSTEM,budget)
        } catch (err) {
            console.error('\n [请求失败]', err)
        }
        ask()
    })
}
ask()
