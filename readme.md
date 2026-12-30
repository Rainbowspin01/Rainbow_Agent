# 开发一个智能体

## 初始化
1. pnpm add ai @ai-sdk/openai dotenv
 - ai: 是一个vercel的 AI sdk,没有它就用fetch发请求，有了它就不需要自己处理SSE流式解析、错误重试、请求格式等基本工作
 - @ai-sdk/openai: 是openai兼容协议适配器
 - dotenv: 是一个环境变量解析工具

2. 配置 tsconfig.json

## 进程持久化
 1. readline: 读取用户输入
 2. 消息历史：把之前的对话传给模型

## 总结
 1. 模型的调用：streamText + model
 2. 消息管理
 3. 交互循环： ask递归  readline -> streamText -> push -> readline 循环

# 从能聊天到能干活
 - 差一个循环：模型不止跑一次而是跑一个循环-->想、做、看结果 
 - think -> act -> observer

## 工具组成
1. description
2. inputSchema
3. execute

## streamText + whenstop
- 导致了AI SDK会自动创建一个循环，直到stopWhen条件不满足循环结束。但是这个循环是隐藏起来的，我们无法干预。

- 生产级别的Agent，都需要自己能控制循环，每次循环中间做一些其他的操作。比如：token追踪，超时处理，错误处理等。

## 自己动手开发AgentTool
 1. 定义了工(description + inputSchema + execute)
 2. streamText 加了tools参数
 3. 用fullStream 替换了 textStream,处理工具调用和结果返回
 4. 加了一个while循环，每次循环只处理一个消息

# 给Agent装保险丝
 1. 循环检测
   - 通用重复：重复调用单个工具，参数相同，结果相同
   - 乒乓循环：A-B-A-B-A-B...重复切换调用，结果也无进展
  * 工具指纹：工具名 + 参数 做一次确定性JSON序列化，然后哈希加密，同样的输入加同样的输出就说明是无进展
  * 滑动窗口：维护一个窗口，窗口大小为几个工具调用，如果窗口内有重复的工具调用，说明是无进展死循环
   - 5次：提醒模型；8次：阻断工具调用，强制结束循环；10次：强制结束循环

 2. Token 预算
  - 模型的过度生成
  - 用户直接方便查看token使用情况

  * 输入 + 输出 = 总token消耗
  
 3. API容错
  - 做错误分类
  - 值得重试的错误就采用指数退避+随机抖动的策略重试
  - 在每一次循环中都要检查LLM返回的内容，如果存在错误，就重试

# Tool System
 1. ToolRegistry 打造一个工具注册表 （解耦工具的定义和调用）
 2. 打造真实工具
 3. 工具的并发问题：同时执行写入和读取操作会导致数据不一致
   - 解决：打造一个读写锁，允许并发的工具，获取一个”共享锁“，不允许并发的工具获取“独占锁”
## 工具列表
 1. 读取文件 readFile
 2. 写入文件 writeFile
 3. 读取目录下的所有文件 listDir
 4. 编辑文件 editFile
 5. 按模式找文件 glob
 6. 精准搜索内容 grep
 7. 命令执行 bash  (核心工具)
 8. 抓取网页 fetchUrl
 9. 搜索网络 search （tavily）