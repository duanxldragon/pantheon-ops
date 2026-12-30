# Plan

1. 审查 harness 两次增量提交，执行官方 --update 更新 sourceCommit 并验证严格模式。
2. 提交任务/文档改动使工作树干净后，构建前端 dist 与后端候选二进制并生成 RC1-011 JSON/log。
3. 单独归档候选事实并走 PR 合入 main。
