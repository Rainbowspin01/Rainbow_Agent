import { jsonSchema } from 'ai'
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { type ToolDefintion } from './tool-registry.ts'
import path, { resolve, join, relative } from 'node:path'
import fg from 'fast-glob'

export const readFileTool: ToolDefintion = {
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

export const writeFileTool: ToolDefintion = {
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

export const listDirectoryTool: ToolDefintion = {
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
    execute: async ({ path = '.' }: { path: string }) => {
        const resolved = resolve(path)
        return readdirSync(resolved).map(name => {
            const stat = statSync(join(resolved, name)) //获取文件或目录的统计信息
            return `${stat.isDirectory() ? '[DIR]' : '[FILE]'} ${name}`
        }).join('\n')
    }
}

export const editFileTool: ToolDefintion = {
    name: 'edit_file',
    description: '精确替换文件中的指定内容，用 old_string 定位要替换的内容，用 new_string 替换它，不是全量覆写，只改你指定的部分',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: '文件的路径',
            },
            old_string: {
                type: 'string',
                description: '要替换的内容',
            },
            new_string: {
                type: 'string',
                description: '用来替换的新内容',
            },
        },
        required: ['path', 'old_string', 'new_string'],
        additionalProperties: false,
    }),
    isConcurrecySafe: false, // 编辑文件时，不能并行执行
    isReadOnly: false,
    execute: async ({ path, old_string, new_string }: { path: string; old_string: string; new_string: string }) => {
        const resolved = resolve(path) //解析字符串路径为绝对路径
        if (!existsSync(resolved)) {
            return `文件${path}不存在`
        }
        const content = readFileSync(resolved, 'utf-8')
        const count = content.split(old_string).length - 1
        if (count === 0) {
            return `文件${path}中未找到要替换的的内容，请检查old_string是否与文件中内容完全一致(包括空格和换行)`
        }
        if (count > 1) {
            return `文件${path}中找到${count}个匹配的内容，请提供更多上下文让old_string唯一。`
        }
        const updated = content.replace(old_string, new_string)
        writeFileSync(resolved, updated, 'utf-8')
        return `已成功替换${old_string.length}个字符的内容为${new_string.length}个字符的内容到 ${path}`
    }
}

export const globTool: ToolDefintion = {
    name: 'glob',
    description: '按模式搜索文件，支持 * 和 ** 通配符，如 "src/**/*.ts"匹配src下所有ts文件',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            pattern: {
                type: 'string',
                description: '搜索模式，如"**/*.ts"、"src/**/*.json"等',
            },
            path: {
                type: 'string',
                description: '搜索的路径，默认当前目录',
            },
        },
        required: ['pattern', 'path'],
        additionalProperties: false,
    }),
    isConcurrecySafe: true,
    isReadOnly: true,
    execute: async ({ pattern, path = '.' }: { pattern: string; path?: string; }) => {
        const results = await fg(pattern, {
            cwd: resolve(path),
            ignore: ['node_modules/**', '.git/**'],
            dot: false,
            onlyFiles: true, // 只返回文件路径，不返回目录路径
            followSymbolicLinks: false, // 不跟随符号链接
        })
        if (results.length === 0) {
            return `未找到符合模式${pattern}的文件`
        }
        return results.sort().join('\n')
    }
}

export const grepTool: ToolDefintion = {
    name: 'grep',
    description: '在文件中搜索指定模式的内容，返回匹配的行号和内容',
    parameters: jsonSchema({
        type: 'object',
        properties: {
            pattern: {
                type: 'string',
                description: '搜索模式（正则表达式）',
            },
            path: {
                type: 'string',
                description: '搜索路径（文件或目录），默认为当前目录',
            },
        },
        required: ['pattern', 'path'],
        additionalProperties: false,
    }),
    isConcurrecySafe: true,
    isReadOnly: true,
    maxResultChars: 3000,
    execute: async ({ pattern, path = '.' }: { pattern: string; path?: string; }) => {
        const baseDir = resolve(path)
        const regex = new RegExp(pattern, 'i')
        const matches: string[] = []
        const SKIP = new Set(['node_modules', '.git', 'dist'])
        const BIN_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.woff', '.woff2', '.ico', '.lock'])
        const stat = statSync(baseDir) // 读取路径对应的目录的统计信息
        function searchFile(filePath: string) {
            if (matches.length >= 50) return
            const ext = filePath.slice(filePath.lastIndexOf('.')) //获得文件后缀
            if (BIN_EXT.has(ext)) return
            let content: string
            try { content = readFileSync(filePath, 'utf-8') }
            catch { return }
            const lines = content.split('\n')
            const rel = relative(baseDir, filePath) // 相对路径
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i]
                if (regex.test(line)) {
                    matches.push(`${rel}:${i + 1}: ${line.trim()}`)  //['/src/index.ts:2 : import { statSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'']
                    if (matches.length >= 50) return
                }
            }
        }
        function walk(dir: string) {
            if (matches.length >= 50) return;
            let entries: string[];
            try { entries = readdirSync(dir); } catch { return; }
            for (const name of entries) {
                if (SKIP.has(name)) continue;
                const full = join(dir, name);
                try {
                    const stat = statSync(full);
                    if (stat.isDirectory()) walk(full);
                    else searchFile(full);
                } catch { /* skip */ }
            }
        }

        if (stat.isFile()) {  //如果是文件
            searchFile(baseDir)
        } else {
            walk(baseDir)
        }
        if (matches.length === 0) {
            return `未找到符合模式${pattern}的内容`
        }
        const suffix = matches.length > 50 ? '\n...(结果被截断，共50+条匹配)' : ''
        return matches.join('\n') + suffix
    }
}


export const allTools: ToolDefintion[] = [
    readFileTool,
    writeFileTool,
    listDirectoryTool,
    editFileTool,
    globTool,
    grepTool,
]