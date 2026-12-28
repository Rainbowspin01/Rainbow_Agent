import { createHash } from 'node:crypto' //node自带的crypto模块用于哈希加密

//死循环检测
export type DetectorKind = 'generic_repeat' | 'ping_pong' | 'global_critical_breaker'
export type DetectionResult =
    | { stuck: false }
    | { stuck: true; level: 'warning' | 'critical' | 'breaker'; detector: DetectorKind; count: number; message: string }

export interface ToolCallRecord {
    toolName: string
    argsHash: string
    resultHash?: string
    timestamp: number
}

const HISTORY_SIZE = 30;  //滑动窗口大小
const WARNING_THRESHOLD = 10;  //警告阈值  10
const CRITICAL_THRESHOLD = 20;  //严重阈值  20
const BREAKER_THRESHOLD = 30;  //熔断阈值  30  

function stableStringify(value: unknown): string {  //参数序列化
    if (value === null || typeof value !== 'object') return JSON.stringify(value)
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
    const keys = Object.keys(value).sort()
    return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify((value as any)[k])}`).join(',')}}`
}

function hash(input: string) {
    //创建一个sha256哈希对象，更新输入，获取哈希值，转换为十六进制字符串，返回前16位
    return createHash('sha256').update(input).digest('hex').slice(0, 16)
}

//工具指纹
function hashToolCall(toolName: string, params: unknown) {
    return `${toolName}:${hash(stableStringify(params))}`
}

function hashresult(result: unknown){
    return hash(stableStringify(result))
}

const history: ToolCallRecord[] = []

export function recordCall(toolName: string, params: unknown) {  //往history数组中存入历史调用
    history.push({
        toolName,
        argsHash: hashToolCall(toolName, params),
        timestamp: Date.now(),
    })
    if (history.length > HISTORY_SIZE) history.shift()
}

export function recordResult(toolName: string, params: unknown, result: unknown){//  //将工具执行的结果处理成哈希值
    const argsHash = hashToolCall(toolName, params)
    const resultH = hashresult(result)
    for (let i =history.length - 1; i >= 0; i--) {
        if(history[i].toolName === toolName && history[i].argsHash === argsHash && !history[i].resultHash){
            history[i].resultHash = resultH
            break
        }
    }
}

export function resetHistory(){
    history.length = 0
}

//检测器
function getNoProgressStreak(toolName: string, argsHash: string): number {  //获取无进展次数
    let streak = 0
    let lastResultHash: string | undefined
    for (let i = history.length - 1; i >= 0; i--) {
        const r = history[i]
        if (r.toolName !== toolName || r.argsHash !== argsHash) continue
        if (!r.resultHash) continue
        if (!lastResultHash) {
            lastResultHash = r.resultHash
            streak = 1
            continue
        }
        if (r.resultHash !== lastResultHash) break  //结果有变化，无进展结束
        streak++
    }
    return streak
}

function getPingPongCount(currentHash: string): number {  //获取乒乓循环次数
    if (history.length < 3) return 0
    const last = history[history.length - 1]
    let otherHash: string | undefined
    for (let i = history.length - 2; i >= 0; i--) {
        if (history[i].argsHash !== last.argsHash) {
            otherHash = history[i].argsHash
            break
        }
    }
    if (!otherHash) return 0

    let count = 0
    for (let i = history.length - 1; i >= 0; i--) {
        const expected = count % 2 === 0 ? last.argsHash : otherHash
        if (history[i].argsHash !== expected) break
        count++
    }
    if (currentHash === otherHash&&count >= 2) return count + 1
    return 0
}

//主检测函数
export function detect(toolName: string, params: unknown): DetectionResult {
    //得到工具指纹
    const argsHash = hashToolCall(toolName, params)
    //乒乓循环：A-B-A-B 交替（已含本次调用）
    const PingPong = getPingPongCount(argsHash)
    if (PingPong >= BREAKER_THRESHOLD) {  //熔断
        return { stuck: true, level: 'breaker', detector: 'ping_pong', count: PingPong, message: `[熔断]检测到${PingPong}次乒乓循环，强制熔断` }
    }
    if (PingPong >= CRITICAL_THRESHOLD) {  //严重
        return { stuck: true, level: 'critical', detector: 'ping_pong', count: PingPong, message: `[严重]检测到${PingPong}次乒乓循环，建议切换思路` }
    }
    if (PingPong >= WARNING_THRESHOLD) {  //警告
        return { stuck: true, level: 'warning', detector: 'ping_pong', count: PingPong, message: `[警告]检测到${PingPong}次乒乓循环，警告，建议切换思路` }
    }

    //相同的指纹得到的结果是否无进展
    const noProgress = getNoProgressStreak(toolName, argsHash) + 1  //含本次调用
    if (noProgress >= BREAKER_THRESHOLD) {  //熔断
        return { stuck: true, level: 'breaker', detector: 'global_critical_breaker', count: noProgress, message: `[熔断]${toolName}已经重复${noProgress}次无进展，强制熔断` }
    }
    if (noProgress >= CRITICAL_THRESHOLD) {  //通用重复
        return { stuck: true, level: 'critical', detector: 'global_critical_breaker', count: noProgress, message: `[严重]${toolName}已经重复${noProgress}次无进展，建议切换思路` }
    }
    if (noProgress >= WARNING_THRESHOLD) {  //警告
        return { stuck: true, level: 'warning', detector: 'global_critical_breaker', count: noProgress, message: `[警告]${toolName}已经重复${noProgress}次无进展，警告，建议切换思路` }
    }

    const recentCount = history.filter(h => h.toolName === toolName && h.argsHash === argsHash).length + 1  //含本次调用
    if (recentCount >= BREAKER_THRESHOLD) {  //熔断
        return { stuck: true, level: 'breaker', detector: 'generic_repeat', count: recentCount, message: `[熔断]${toolName}已经重复${recentCount}次，强制熔断` }
    }
    if (recentCount >= CRITICAL_THRESHOLD) {  //严重
        return { stuck: true, level: 'critical', detector: 'generic_repeat', count: recentCount, message: `[严重]${toolName}已经重复${recentCount}次，建议切换思路` }
    }
    if (recentCount >= WARNING_THRESHOLD) {  //警告
        return { stuck: true, level: 'warning', detector: 'generic_repeat', count: recentCount, message: `[警告]${toolName}已经重复${recentCount}次，警告，建议切换思路` }
    }
    return { stuck: false }
}