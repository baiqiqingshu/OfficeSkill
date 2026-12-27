const componentCatalog = [
  {"key":"modal","group":"业务","groupEn":"business","name":"弹窗","scene":"采购审批","sceneEn":"purchase approval","keywords":["对话框","确认","dialog","approval"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M7 9H11 M15 7L18 10 M18 7L15 10 M13 16H17",
    "node":{"type":"modal","width":448,"text":"审批采购申请","value":"周舟申请采购实验室工作站，金额 ¥ 18,600。","action":"通过审批","cancel":"取消","children":[
      {"type":"field","text":"审批意见","value":"同意采购"}
    ]}},
  {"key":"drawer","group":"业务","groupEn":"business","name":"抽屉","scene":"采购审批","sceneEn":"purchase approval","keywords":["侧滑","指派","assignment","approval"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M14 4V20 M11 12H6 M9 9L6 12L9 15",
    "node":{"type":"drawer","width":400,"text":"指派审批人","value":"为 PO-128 选择财务复核人。","action":"确认指派","cancel":"取消","children":[
      {"type":"tree","text":"所属部门","items":["全部部门","研发中心","财务部","预算组","核算组"],"levels":[0,1,1,2,2],"active":3},
      {"type":"person-picker","text":"审批人","items":["程悦","方晨","许然"],"active":0}
    ]}},
  {"key":"tree","group":"业务","groupEn":"business","name":"树形列表","scene":"组织管理","sceneEn":"organization management","keywords":["部门","目录","department","directory"],
    "icon":"M9 3H15V9H9Z M3 15H9V21H3Z M15 15H21V21H15Z M12 9V12 M6 15V12H18V15",
    "node":{"type":"tree","width":272,"text":"所属部门","items":["全部部门","研发中心","研发一组","研发二组","财务部"],"levels":[0,1,2,2,1],"active":2}},
  {"key":"person-picker","group":"业务","groupEn":"business","name":"人员选择器","scene":"组织管理","sceneEn":"organization management","keywords":["审批人","选人","user","assignee"],
    "icon":"M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7Z M3 20V18Q3 14 9 14H11 M13 17L16 20L21 14",
    "node":{"type":"person-picker","width":360,"text":"审批人","items":["林青","程悦","方晨"],"active":0}},
  {"key":"steps","group":"业务","groupEn":"business","name":"步骤条","scene":"采购审批","sceneEn":"purchase approval","keywords":["流程","进度","workflow","stepper"],
    "icon":"M2 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M6 10H10 M10 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M14 10H18 M18 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M2 17H6 M10 17H14 M18 17H22",
    "node":{"type":"steps","width":520,"text":"审批流程","items":["提交申请","部门审批","财务复核","采购执行"],"active":2}},
  {"key":"timeline","group":"业务","groupEn":"business","name":"时间线","scene":"审计追踪","sceneEn":"audit trail","keywords":["历史","审批记录","audit","history"],
    "icon":"M3 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z M6 9V15 M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z M13 6H21 M13 18H19",
    "node":{"type":"timeline","width":320,"text":"审批记录","items":["周舟提交申请","林青同意采购","等待财务复核"],"active":2}},
  {"key":"upload","group":"业务","groupEn":"business","name":"上传区","scene":"数据管理","sceneEn":"data management","keywords":["文件","附件","file","attachment"],
    "icon":"M12 15V3 M7 8L12 3L17 8 M3 14V18Q3 20 5 20H19Q21 20 21 18V14",
    "node":{"type":"upload","width":360,"text":"上传采购附件","value":"将报价单拖到此处，或点击选择文件"}},
  {"key":"form-group","group":"业务","groupEn":"business","name":"表单分组","scene":"信息录入","sceneEn":"data entry","keywords":["申请","字段","fields","section"],
    "icon":"M3 3H11 M3 7H21V12H3Z M3 16H10V21H3Z M14 16H21V21H14Z",
    "node":{"type":"form-group","width":520,"text":"申请信息","columns":2,"children":[
      {"type":"field","text":"申请人","value":"周舟"},
      {"type":"field","text":"申请部门","value":"研发中心"}
    ]}},
  {"key":"text","group":"基础","groupEn":"basic","name":"文字","scene":"内容展示","sceneEn":"content display","keywords":["文本","标题","title","label"],
    "icon":"M4 8V4H20V8 M12 4V20 M8 20H16",
    "node":{"type":"text","text":"采购申请","size":20}},
  {"key":"rect","group":"基础","groupEn":"basic","name":"矩形","scene":"内容展示","sceneEn":"content display","keywords":["形状","背景","rectangle","shape"],
    "icon":"M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5Z",
    "node":{"type":"rect","width":240,"height":104}},
  {"key":"button","group":"基础","groupEn":"basic","name":"按钮","scene":"操作反馈","sceneEn":"feedback","keywords":["提交","新建","submit","action"],
    "icon":"M11 18H5Q3 18 3 16V8Q3 6 5 6H19Q21 6 21 8V12 M7 12H10 M14 12L21 15L18 17L17 21Z",
    "node":{"type":"button","text":"新建申请"}},
  {"key":"badge","group":"基础","groupEn":"basic","name":"状态标签","scene":"操作反馈","sceneEn":"feedback","keywords":["标记","tag","status"],
    "icon":"M9 6H15A6 6 0 0 1 15 18H9A6 6 0 0 1 9 6Z M9 12L11 14L15 10",
    "node":{"type":"badge","text":"财务复核"}},
  {"key":"tabs","group":"基础","groupEn":"basic","name":"选项卡","scene":"网站导航","sceneEn":"website navigation","keywords":["页签","标签页","navigation","tab"],
    "icon":"M2 18H22 M4 18V8Q4 6 6 6H9Q11 6 11 8V18 M14 8H18Q20 8 20 10V18",
    "node":{"type":"tabs","width":360,"items":["待我审批 (12)","已处理","抄送我的"],"active":0}},
  {"key":"pagination","group":"基础","groupEn":"basic","name":"分页","scene":"数据管理","sceneEn":"data management","keywords":["翻页","页码","pager"],
    "icon":"M6 9L3 12L6 15 M18 9L21 12L18 15 M10 7H14Q15 7 15 8V16Q15 17 14 17H10Q9 17 9 16V8Q9 7 10 7Z",
    "node":{"type":"pagination","width":336,"text":"共 12 条，每页 4 条","items":["1","2","3"],"active":0}},
  {"key":"input","group":"表单","groupEn":"form","name":"输入框","scene":"信息录入","sceneEn":"data entry","keywords":["文本框","textbox"],
    "icon":"M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5Z M8 9V15 M12 12H17",
    "node":{"type":"input","text":"请输入采购内容"}},
  {"key":"search","group":"表单","groupEn":"form","name":"搜索框","scene":"数据管理","sceneEn":"data management","keywords":["查询","检索","query"],
    "icon":"M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10Z M15 15L21 21",
    "node":{"type":"search","text":"搜索单号或采购内容"}},
  {"key":"select","group":"表单","groupEn":"form","name":"下拉框","scene":"数据管理","sceneEn":"data management","keywords":["筛选","选择","filter","dropdown"],
    "icon":"M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5Z M8 10L12 14L16 10",
    "node":{"type":"select","text":"全部部门"}},
  {"key":"date","group":"表单","groupEn":"form","name":"日期选择器","scene":"信息录入","sceneEn":"data entry","keywords":["日历","时间","calendar","picker"],
    "icon":"M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5Z M8 3V7 M16 3V7 M3 10H21 M7 15H9 M14 15H16",
    "node":{"type":"date","text":"2027-01-08"}},
  {"key":"field","group":"表单","groupEn":"form","name":"表单字段","scene":"信息录入","sceneEn":"data entry","keywords":["输入","标签","input","label"],
    "icon":"M3 5H11 M5 10H19Q21 10 21 12V18Q21 20 19 20H5Q3 20 3 18V12Q3 10 5 10Z M7 15H12",
    "node":{"type":"field","width":264,"text":"采购内容","value":"实验室工作站"}},
  {"key":"switch","group":"表单","groupEn":"form","name":"开关","scene":"参数配置","sceneEn":"parameter configuration","keywords":["启用","切换","toggle","config"],
    "icon":"M9 6H15A6 6 0 0 1 15 18H9A6 6 0 0 1 9 6Z M12 12A3 3 0 1 0 18 12A3 3 0 1 0 12 12Z",
    "node":{"type":"switch","text":"加急审批","checked":true}},
  {"key":"panel","group":"布局","groupEn":"layout","name":"面板","scene":"页面布局","sceneEn":"page layout","keywords":["卡片","容器","card","container"],
    "icon":"M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z M3 9H21 M7 6H11",
    "node":{"type":"panel","width":360,"text":"预算执行","children":[
      {"type":"progress","text":"季度预算已用","value":72}
    ]}},
  {"key":"grid","group":"布局","groupEn":"layout","name":"网格","scene":"页面布局","sceneEn":"page layout","keywords":["栅格","矩阵","matrix"],
    "icon":"M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z",
    "node":{"type":"grid","width":480,"columns":2,"children":[
      {"type":"stat","text":"待我审批","value":12},
      {"type":"stat","text":"本月已通过","value":86}
    ]}},
  {"key":"split","group":"布局","groupEn":"layout","name":"分栏","scene":"页面布局","sceneEn":"page layout","keywords":["并排","列","columns","row"],
    "icon":"M3 4H13V20H3Z M17 4H21V20H17Z",
    "node":{"type":"split","width":480,"children":[
      {"type":"search","text":"搜索单号或采购内容","grow":2,"minWidth":220},
      {"type":"select","text":"全部部门","minWidth":136}
    ]}},
  {"key":"sidebar","group":"布局","groupEn":"layout","name":"侧边栏","scene":"网站导航","sceneEn":"website navigation","keywords":["菜单","侧栏","navigation","menu"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M10 4V20 M6 8H7 M6 12H7 M6 16H7",
    "node":{"type":"sidebar","text":"采购中心","items":["工作台","采购申请","物资目录","采购分析"],"active":1}},
  {"key":"table","group":"数据","groupEn":"data","name":"表格","scene":"数据管理","sceneEn":"data management","keywords":["列表","明细","list","records"],
    "icon":"M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z M3 9H21 M3 15H21 M10 3V21",
    "node":{"type":"table","width":520,"columns":["申请单号","采购内容","申请金额","当前环节"],"linkColumn":0,"badges":{"部门审批":"warning","财务复核":"success","加急审批":"danger"},"rows":[["PO-128","实验室工作站","¥ 18,600","加急审批"],["PO-127","会议室显示器","¥ 4,200","财务复核"],["PO-126","工位扩展坞","¥ 1,280","部门审批"],["PO-125","样品运输箱","¥ 980","部门审批"]]}},
  {"key":"stat","group":"数据","groupEn":"data","name":"统计卡","scene":"数据分析","sceneEn":"data analysis","keywords":["指标","看板","kpi","metric"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M7 8H11 M7 16L10 13L13 16L17 11",
    "node":{"type":"stat","text":"本月核准金额","value":"¥ 126,800"}},
  {"key":"progress","group":"数据","groupEn":"data","name":"进度条","scene":"工程监测","sceneEn":"engineering monitoring","keywords":["完成率","比例","percent","monitoring"],
    "icon":"M3 6H9 M17 6H21 M6 11H18A3 3 0 0 1 18 17H6A3 3 0 0 1 6 11Z M13 11V17",
    "node":{"type":"progress","width":320,"text":"季度预算已用","value":72}},
  {"key":"line-chart","group":"数据","groupEn":"data","name":"折线图","scene":"数据分析","sceneEn":"data analysis","keywords":["趋势","曲线","trend"],
    "icon":"M3 3V21H21 M6 15L10 10L14 13L20 6",
    "node":{"type":"line-chart","width":440,"text":"近七日申请量（单）","items":["周一","周二","周三","周四","周五","周六","周日"],"values":[8,6,17,12,15,22,14]}},
  {"key":"bar-chart","group":"数据","groupEn":"data","name":"条形图","scene":"数据分析","sceneEn":"data analysis","keywords":["柱状图","排行","ranking"],
    "icon":"M3 3V21H21 M7 6H19 M7 11H14 M7 16H17",
    "node":{"type":"bar-chart","width":400,"text":"部门核准金额（元）","items":["研发中心","运营部","行政部","质量部","财务部"],"values":[48600,32500,21800,14600,9300]}},
  {"key":"data-list","group":"企业","groupEn":"enterprise","name":"数据台账","scene":"数据管理","sceneEn":"data management","keywords":["筛选","分页","表格","查询","crud","filter","table","pagination"],
    "icon":"M3 4H21V20H3Z M3 9H21 M3 14H21 M10 9V20",
    "node":{"type":"panel","width":680,"text":"设备台账","children":[
      {"type":"split","children":[
        {"type":"search","text":"搜索编号或设备名称","grow":2},
        {"type":"select","text":"全部状态"},
        {"type":"button","text":"新增设备"}
      ]},
      {"type":"table","columns":["编号","设备名称","所属站点","状态"],"linkColumn":0,"badges":{"在线":"success","检修":"warning"},"rows":[["EQ-021","测距仪","东站","在线"],["EQ-022","雨量计","北站","检修"]]},
      {"type":"pagination","text":"共 6 条，每页 2 条","items":["1","2","3"],"active":0}
    ]}},
  {"key":"batch-import","group":"企业","groupEn":"enterprise","name":"批量导入","scene":"数据管理","sceneEn":"data management","keywords":["上传","校验","文件","data","excel","csv","upload"],
    "icon":"M4 3H14L20 9V21H4Z M14 3V9H20 M8 15H16 M13 12L16 15L13 18",
    "node":{"type":"modal","width":480,"text":"导入设备","value":"仅支持包含设备编号和名称的 CSV 文件。","action":"开始校验","cancel":"取消","children":[
      {"type":"upload","text":"选择设备清单","value":"拖入文件，或点击选择"},
      {"type":"switch","text":"跳过重复编号","checked":true}
    ]}},
  {"key":"parameter-config","group":"企业","groupEn":"enterprise","name":"参数设置","scene":"参数配置","sceneEn":"parameter configuration","keywords":["采集","表单","系统设置","settings","form","sampling"],
    "icon":"M3 6H7 M11 6H21 M3 17H13 M17 17H21 M7 4H11V8H7Z M13 15H17V19H13Z",
    "node":{"type":"panel","width":520,"text":"采集参数","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"采样间隔（秒）","value":"30"},
        {"type":"field","text":"超时（秒）","value":"5"}
      ]},
      {"type":"switch","text":"失败自动重试","checked":true},
      {"type":"button","text":"保存配置"}
    ]}},
  {"key":"threshold-rule","group":"企业","groupEn":"enterprise","name":"阈值规则","scene":"参数配置","sceneEn":"parameter configuration","keywords":["监测","预警","告警","config","alert","limit"],
    "icon":"M3 3V21H21 M3 8H21 M6 17L11 12L15 14L20 5",
    "node":{"type":"drawer","width":400,"text":"位移告警规则","value":"连续三次超过阈值时通知值班人员。","action":"保存规则","cancel":"取消","children":[
      {"type":"field","text":"位移上限（mm）","value":"8"},
      {"type":"person-picker","text":"通知对象","items":["陈川","王宁","刘方"],"active":1},
      {"type":"switch","text":"短信提醒","checked":true}
    ]}},
  {"key":"site-header","group":"企业","groupEn":"enterprise","name":"顶部导航","scene":"网站导航","sceneEn":"website navigation","keywords":["官网","菜单","页头","导航栏","navbar","navigation","menu","website"],
    "icon":"M3 4H21V20H3Z M3 11H21 M6 8H8 M11 8H13 M16 8H18",
    "node":{"type":"split","width":800,"children":[
      {"type":"text","text":"云桥科技","size":20,"minWidth":110},
      {"type":"tabs","items":["首页","产品中心","解决方案","关于我们"],"active":1,"grow":4,"minWidth":340},
      {"type":"button","text":"联系我们","minWidth":108}
    ]}},
  {"key":"site-directory","group":"企业","groupEn":"enterprise","name":"帮助目录","scene":"网站导航","sceneEn":"website navigation","keywords":["文档","树形","搜索","navigation","docs","help","tree"],
    "icon":"M3 4H10L13 7H21V20H3Z M7 12H17 M7 16H14",
    "node":{"type":"panel","width":320,"text":"帮助中心","children":[
      {"type":"search","text":"搜索文档"},
      {"type":"tree","text":"使用指南","items":["快速开始","项目管理","创建项目","邀请成员","常见问题"],"levels":[0,0,1,1,0],"active":2}
    ]}},
  {"key":"sensor-monitor","group":"企业","groupEn":"enterprise","name":"测点趋势","scene":"工程监测","sceneEn":"engineering monitoring","keywords":["传感器","沉降","折线图","监控","engineering","monitoring","trend","chart"],
    "icon":"M2 12H7L10 4L14 20L17 12H22",
    "node":{"type":"panel","width":560,"text":"北桥墩 · S-03","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"stat","text":"累计沉降","value":"3.6 mm"},
        {"type":"stat","text":"预警阈值","value":"8 mm"}
      ]},
      {"type":"line-chart","text":"沉降趋势（mm）","items":["08:00","09:00","10:00","11:00","12:00"],"values":[2,2.4,2.3,3,3.6]}
    ]}},
  {"key":"project-progress","group":"企业","groupEn":"enterprise","name":"施工进度","scene":"工程监测","sceneEn":"engineering monitoring","keywords":["工期","项目","进度条","看板","engineering","monitoring","dashboard"],
    "icon":"M4 3V21 M7 6H15 M10 12H20 M8 18H17",
    "node":{"type":"panel","width":420,"text":"东线隧道 · 本期完成率","children":[
      {"type":"progress","text":"开挖","value":92},
      {"type":"progress","text":"初期支护","value":78},
      {"type":"progress","text":"二次衬砌","value":55}
    ]}},
  {"key":"audit-log","group":"企业","groupEn":"enterprise","name":"审计日志","scene":"审计告警","sceneEn":"audit alerts","keywords":["操作记录","追踪","安全","history","security","activity"],
    "icon":"M4 3H20V21H4Z M8 8H16 M8 12H16 M8 16H13",
    "node":{"type":"panel","width":620,"text":"操作审计","children":[
      {"type":"split","children":[
        {"type":"search","text":"搜索操作人或资源"},
        {"type":"date","text":"2027-01-08"}
      ]},
      {"type":"table","columns":["时间","操作人","操作","结果"],"badges":{"成功":"success","拒绝":"danger"},"rows":[["10:32","林青","导出清单","拒绝"],["09:21","许然","更新阈值","成功"]]}
    ]}},
  {"key":"alert-response","group":"企业","groupEn":"enterprise","name":"告警处置","scene":"审计告警","sceneEn":"audit alerts","keywords":["异常","报警","事件","工单","时间线","alarm","incident","timeline"],
    "icon":"M12 3L22 20H2Z M12 9V13 M12 16V17",
    "node":{"type":"drawer","width":420,"text":"告警 AL-206","value":"北站雨量计连续 10 分钟无数据。","action":"确认处置","cancel":"稍后处理","children":[
      {"type":"timeline","text":"事件进展","items":["09:20 设备离线","09:30 触发告警","09:32 已派单"],"active":2},
      {"type":"field","text":"处理意见","value":"安排现场检查供电线路"}
    ]}}
];
