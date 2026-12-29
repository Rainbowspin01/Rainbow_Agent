import { jsonSchema } from 'ai'
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { type ToolDefintion } from './tool-registry.ts'
import { resolve, join } from 'node:path'

export const readFileTool: ToolDefintion ={
    name: 'read_file',
    description: '读取指定路径的文件内容',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: '文件的路径',
            },
        },
        required: ['path'],
        additionalProperties: false,
    }),
    isConcurrecySafe: true,
    isReadOnly: true,
    maxResultChars: 50000,  //生产环境一般用50000+
    execute: async ({ path }: { path: string }) => {
        return readFileSync(resolve(path), 'utf-8')
    }
}

export const writeFileTool: ToolDefintion ={
    name: 'write_file',
    description: '写入内容到指定路径的文件中',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: '文件的路径',
            },
            content: {
                type: 'string',
                description: '要写入的文件内容',
            },
        },
        required: ['path', 'content'],
        additionalProperties: false,
    }),
    isConcurrecySafe: false, // 写入文件时，不能并行执行
    isReadOnly: false,
    execute: async ({ path, content }: { path: string; content: string }) => {
        writeFileSync(resolve(path), content, 'utf-8')
        return `已成功写入${content.length}个字符的内容到 ${path}`
    }
}

export const listDirectoryTool: ToolDefintion ={
    name: 'list_directory',
    description: '列出指定路径下的所有文件和子目录',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: '要列出的目录路径,默认当前目录',
            },
        },
        required: [],
        additionalProperties: false,
    }),
    isConcurrecySafe: true,
    isReadOnly: true,
    execute: async ({ path='.' }: { path: string }) => {
        const resolved = resolve(path)
        return readdirSync(resolved).map(name => {
            const stat = statSync(join(resolved, name)) //获取文件或目录的统计信息
            return `${stat.isDirectory() ? '[DIR]' : '[FILE]'} ${name}`
        }).join('\n')
    }
}

export const allTools:ToolDefintion[]=[
    readFileTool,
    writeFileTool,
    listDirectoryTool
]