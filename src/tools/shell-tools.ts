import { type ToolDefintion } from './tool-registry.ts'
import { jsonSchema } from 'ai'
import { execSync } from 'node:child_process'

export const bashTool: ToolDefintion = {
    name: 'bash',
    description: '执行shell命令并返回输出,适合运行脚本、检查环境、执行构建等操作',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            command: {
                type: 'string',
                description: '要执行的shell命令',
            },
        },
        required: ['command'],
        additionalProperties: false,
    }),
    isConcurrecySafe: false,
    isReadOnly: false,
    maxResultChars: 4000,
    execute: async ({ command }: { command: string }) => {
        try {
            execSync('echo test', { stdio: 'ignore' })  //执行命令，忽略输出
        }
        catch (error) {
            return `[bash 不可用] 当前Sandbox环境不支持执行shell命令。本地终端 pnpm start 可使用bash工具`
        }
        try {
            const output = execSync(command, {
                encoding: 'utf-8',
                timeout: 10000,  //10秒超时时间
                maxBuffer: 1024 * 1024, //最大缓冲区大小
            })
            return output || ('命令执行成功，无输出')
        } catch (error: any) {
            return `[执行命令失败] (exit ${error.status || 1}):\n${error.stderr || error.message} `
        }
    }
}

