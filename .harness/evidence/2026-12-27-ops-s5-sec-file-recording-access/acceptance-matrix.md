# S5 SEC-006 验收矩阵（2026-12-27-ops-s5-sec-file-recording-access）

- 基线：pantheon-ops main 07d54fdb21672386c6244dd24d250cd514eddc7f；pantheon-base-v0.26.8（1bbf57854b89941bfa7178285e05b07423743adb）
- 本轮真实验收：
  1. 定向 Go 测试覆盖 7 包：cmdb 1.9s、filemanager 2.3s、webshell 3.0s、recording 20.4s、filedist 79.2s、deploy 68.5s 全部 PASS；cmdb/remote 该 pattern 无匹配测试（no tests to run，仍 PASS）（go-test-file-recording.log）。
  2. 未修改产品代码、权限键或共享契约；未运行真实浏览器/外部存储/SFTP 测试（显式 gap）。

| 验收点                  | 要求                                                                                                                                       | 实测结果                                                                                                                                                                                                                                                                                                                                               | 证据                       | 缺口/后续                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ----------------------------- |
| 文件管理访问控制        | 会话/主机鉴权失败关闭；下载头与流式；上传/mkdir/重命名/删除路由；Content-Disposition 清洗；元数据审计归属                                  | TestFileManagerHandlerFailsClosedAndAuthorizesHost、TestFileManagerDownloadHeadersAndStreaming、TestFileManagerUploadMkdirRenameDeleteRouting、TestContentDispositionSanitizesName、TestFileManagerHandlersRecordMetadataAuditIdentityAndOutcome PASS（cmdb/filemanager）                                                                              | go-test-file-recording.log | 真实浏览器流式与大文件未执行  |
| WebShell 访问控制       | 会话创建失败关闭与主机鉴权；Attach Origin 校验与一次性桥接；审计元数据不含密钥                                                             | pattern-matched WebShell/CreateSession/Attach tests PASS（cmdb/webshell）                                                                                                                                                                                                                                                                              | go-test-file-recording.log | 真实 SSH/WebSocket 目标未执行 |
| 录屏访问控制与保留      | 无解析器/不可见主机/非法 host ID 失败关闭；host 路由传递 DataScope 与 owner tenant；策略租户隔离且受限；内容加密与回放、保留清理、截断上限 | TestRecordingHostRoutesFailClosedWithoutResolver、TestRecordingHostRoutesRejectInvisibleHost、TestRecordingHostRoutesPassDataScopeAndOwnerTenant、TestRecordingPolicyIsTenantScopedAndBounded、TestRecordingEncryptsContentAndReplayReturnsCast、TestRecordingRetentionAndPurge、TestRecordingClampsBoundsAndTruncatesOversize PASS（recording 20.4s） | go-test-file-recording.log | 真实回放流/对象存储未执行     |
| 远程下载元数据与限额    | 远程路由元数据审计；下载处理持久化归属与成功结果；远程请求限额匹配注册路由                                                                 | pattern-matched RemoteAudit/RemoteRequestLimits/DownloadHandler tests PASS（cmdb）                                                                                                                                                                                                                                                                     | go-test-file-recording.log | 真实下载源/外部存储未执行     |
| FileDist 存储与分发访问 | 存储路径规范化与越界拒绝、上传文件名清洗、文件归属可见性、分发撤销、受限角色下载、租约过期/终态、存储秘密与 S3/原子 SFTP 上传              | pattern-matched FileDist/storage/queue tests PASS（filedist 79.2s）                                                                                                                                                                                                                                                                                    | go-test-file-recording.log | 真实 S3/SFTP/多实例租约未执行 |
| Deploy 下载访问与脱敏   | 下载需双权限；UTF-8/分块脱敏；最终范围与编码字节上限；损坏/旧重复秘密下载失败关闭                                                          | TestDownloadRequiresBothLivePermissions、TestDownloadRedactionOverlapsUTF8AndChunkLimit、TestDownloadFinalScopeAndEncodedByteLimit、TestDownloadFailsClosedForCorruptLegacySecret PASS（deploy 68.5s）                                                                                                                                                 | go-test-file-recording.log | 真实对象存储/外部下载源未执行 |

## 显式 gap / 开放 finding

1. 真实浏览器流式下载、录屏回放与 WebSocket/SSH 路径未在本切片执行（依赖真实环境与 S3 暂搁置）。
2. 真实 S3/SFTP、对象存储与多实例租约未连接验证。
3. 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 结论

SEC-006 文件与录屏访问控制定向测试通过（7 包中 6 包执行测试、cmdb/remote 该 pattern 无匹配测试）；保留外部环境、浏览器流式与独立评审 gap，未发现新 P0/P1。
