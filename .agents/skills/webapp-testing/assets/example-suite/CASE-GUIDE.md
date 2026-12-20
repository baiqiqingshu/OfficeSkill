# 改写业务用例

此目录是需按目标应用改写的示例。接口、业务状态、响应码、表名和 DOM ID 均为示范，不能直接代表任意真实订单项目。

先确认接口契约与权限，修改 suite.json 和 fixtures/customer.json。工厂通过 POST 创建客户并核对本例唯一标记，订单通过 `${fixture.buyer.id}` 关联客户。订单是被测对象，创建、审批、页面及 SQL 断言留在用例中。禁止删除已审批订单时改用合法撤销流程或专用测试环境。

预处理位于 setup，执行语句位于 cases，清理位于 teardown。需要额外 SQL 预处理时，将单条 SQL 文件放 sql/，并在 setup 中用 type: sql 引用；不要清空业务表。用户可以只保留后端步骤，也可以替换为由浏览器创建数据、再用 API/SQL 验证。

命名环境如 --env qa 需要 WEBTEST_QA_FRONTEND_URL、WEBTEST_QA_TEST_DATABASE_URL 及测试身份提供的 WEBTEST_QA_TOKEN 或 WEBTEST_QA_TOKEN_FILE。订单在用例 teardown 回收，随后自动回收本例工厂创建的客户。提交工厂、用例、SQL 和说明，不提交运行数据。
