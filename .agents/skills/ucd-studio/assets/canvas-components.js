const componentCatalog = [
  {"key":"modal","group":"业务","groupEn":"business","name":"弹窗","scene":"变更审批","sceneEn":"change approval","keywords":["对话框","确认","配方变更","ECN","dialog","approval"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M7 9H11 M15 7L18 10 M18 7L15 10 M13 16H17",
    "node":{"type":"modal","width":448,"text":"配方变更审批 · ECN-106","value":"刻蚀配方 ET-A 由 V3 升至 V4，适用于 ET-02。","action":"通过审批","cancel":"取消","children":[
      {"type":"field","text":"审批意见","value":"验证批合格，同意发布"}
    ]}},
  {"key":"drawer","group":"业务","groupEn":"business","name":"抽屉","scene":"变更审批","sceneEn":"change approval","keywords":["侧滑","指派","工艺复核","assignment","approval"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M14 4V20 M11 12H6 M9 9L6 12L9 15",
    "node":{"type":"drawer","width":400,"text":"指派审批人","value":"为 ECN-106 选择工艺复核人。","action":"确认指派","cancel":"取消","children":[
      {"type":"tree","text":"所属部门","items":["晶圆一厂","设备部","工艺部","刻蚀组","光刻组"],"levels":[0,1,1,2,2],"active":3},
      {"type":"person-picker","text":"审批人","items":["程悦","方晨","许然"],"active":0}
    ]}},
  {"key":"tree","group":"业务","groupEn":"business","name":"树形列表","scene":"机台管理","sceneEn":"equipment management","keywords":["厂区","目录","机群","机台","fab","directory"],
    "icon":"M9 3H15V9H9Z M3 15H9V21H3Z M15 15H21V21H15Z M12 9V12 M6 15V12H18V15",
    "node":{"type":"tree","width":272,"text":"机台目录","items":["晶圆一厂","刻蚀区","ET-01","ET-02","光刻区"],"levels":[0,1,2,2,1],"active":2}},
  {"key":"person-picker","group":"业务","groupEn":"business","name":"人员选择器","scene":"组织管理","sceneEn":"organization management","keywords":["审批人","选人","user","assignee"],
    "icon":"M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7Z M3 20V18Q3 14 9 14H11 M13 17L16 20L21 14",
    "node":{"type":"person-picker","width":360,"text":"审批人","items":["林青","程悦","方晨"],"active":0}},
  {"key":"steps","group":"业务","groupEn":"business","name":"步骤条","scene":"变更审批","sceneEn":"change approval","keywords":["流程","进度","配方发布","workflow","stepper"],
    "icon":"M2 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M6 10H10 M10 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M14 10H18 M18 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M2 17H6 M10 17H14 M18 17H22",
    "node":{"type":"steps","width":520,"text":"配方变更流程","items":["提交变更","工艺复核","质量审批","版本发布"],"active":2}},
  {"key":"timeline","group":"业务","groupEn":"business","name":"时间线","scene":"审计追踪","sceneEn":"audit trail","keywords":["历史","审批记录","audit","history"],
    "icon":"M3 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z M6 9V15 M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z M13 6H21 M13 18H19",
    "node":{"type":"timeline","width":320,"text":"ECN-106 · 审批记录","items":["周舟提交配方变更","林青完成工艺复核","等待质量审批"],"active":2}},
  {"key":"upload","group":"业务","groupEn":"business","name":"上传区","scene":"数据管理","sceneEn":"data management","keywords":["文件","附件","file","attachment"],
    "icon":"M12 15V3 M7 8L12 3L17 8 M3 14V18Q3 20 5 20H19Q21 20 21 18V14",
    "node":{"type":"upload","width":360,"text":"上传验证报告","value":"将晶圆量测报告拖到此处，或点击选择文件"}},
  {"key":"form-group","group":"业务","groupEn":"business","name":"表单分组","scene":"晶圆批次","sceneEn":"wafer lot","keywords":["批次号","片数","字段","fields","section"],
    "icon":"M3 3H11 M3 7H21V12H3Z M3 16H10V21H3Z M14 16H21V21H14Z",
    "node":{"type":"form-group","width":520,"text":"晶圆批次信息","columns":2,"children":[
      {"type":"field","text":"批次号","value":"LOT-128"},
      {"type":"field","text":"晶圆片数","value":"25","inputType":"number"}
    ]}},
  {"key":"text","group":"基础","groupEn":"basic","name":"文字","scene":"内容展示","sceneEn":"content display","keywords":["文本","标题","title","label"],
    "icon":"M4 8V4H20V8 M12 4V20 M8 20H16",
    "node":{"type":"text","text":"晶圆批次管理","size":20}},
  {"key":"rect","group":"基础","groupEn":"basic","name":"矩形","scene":"内容展示","sceneEn":"content display","keywords":["形状","背景","rectangle","shape"],
    "icon":"M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5Z",
    "node":{"type":"rect","width":240,"height":104}},
  {"key":"button","group":"基础","groupEn":"basic","name":"按钮","scene":"操作反馈","sceneEn":"feedback","keywords":["提交","新建","submit","action"],
    "icon":"M11 18H5Q3 18 3 16V8Q3 6 5 6H19Q21 6 21 8V12 M7 12H10 M14 12L21 15L18 17L17 21Z",
    "node":{"type":"button","text":"新建批次"}},
  {"key":"badge","group":"基础","groupEn":"basic","name":"状态标签","scene":"操作反馈","sceneEn":"feedback","keywords":["标记","tag","status"],
    "icon":"M9 6H15A6 6 0 0 1 15 18H9A6 6 0 0 1 9 6Z M9 12L11 14L15 10",
    "node":{"type":"badge","text":"工艺复核"}},
  {"key":"tabs","group":"基础","groupEn":"basic","name":"选项卡","scene":"网站导航","sceneEn":"website navigation","keywords":["页签","标签页","navigation","tab"],
    "icon":"M2 18H22 M4 18V8Q4 6 6 6H9Q11 6 11 8V18 M14 8H18Q20 8 20 10V18",
    "node":{"type":"tabs","width":360,"items":["待我审批 (12)","已处理","抄送我的"],"active":0}},
  {"key":"pagination","group":"基础","groupEn":"basic","name":"分页","scene":"数据管理","sceneEn":"data management","keywords":["翻页","页码","pager"],
    "icon":"M6 9L3 12L6 15 M18 9L21 12L18 15 M10 7H14Q15 7 15 8V16Q15 17 14 17H10Q9 17 9 16V8Q9 7 10 7Z",
    "node":{"type":"pagination","width":336,"text":"共 12 条，每页 4 条","items":["1","2","3"],"active":0}},
  {"key":"input","group":"表单","groupEn":"form","name":"输入框","scene":"信息录入","sceneEn":"data entry","keywords":["文本框","textbox"],
    "icon":"M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5Z M8 9V15 M12 12H17",
    "node":{"type":"input","text":"请输入晶圆批次号"}},
  {"key":"search","group":"表单","groupEn":"form","name":"搜索框","scene":"晶圆批次","sceneEn":"wafer lot","keywords":["查询","检索","批次号","机台号","query"],
    "icon":"M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10Z M15 15L21 21",
    "node":{"type":"search","text":"搜索批次号或机台号"}},
  {"key":"select","group":"表单","groupEn":"form","name":"下拉框","scene":"数据管理","sceneEn":"data management","keywords":["筛选","选择","filter","dropdown"],
    "icon":"M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5Z M8 10L12 14L16 10",
    "node":{"type":"select","text":"全部工序"}},
  {"key":"date","group":"表单","groupEn":"form","name":"日期选择器","scene":"信息录入","sceneEn":"data entry","keywords":["日历","时间","calendar","picker"],
    "icon":"M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5Z M8 3V7 M16 3V7 M3 10H21 M7 15H9 M14 15H16",
    "node":{"type":"date","text":"2027-01-08"}},
  {"key":"field","group":"表单","groupEn":"form","name":"表单字段","scene":"信息录入","sceneEn":"data entry","keywords":["输入","标签","input","label"],
    "icon":"M3 5H11 M5 10H19Q21 10 21 12V18Q21 20 19 20H5Q3 20 3 18V12Q3 10 5 10Z M7 15H12",
    "node":{"type":"field","width":264,"text":"刻蚀配方","value":"ET-A V4"}},
  {"key":"switch","group":"表单","groupEn":"form","name":"开关","scene":"参数配置","sceneEn":"parameter configuration","keywords":["启用","切换","toggle","config"],
    "icon":"M9 6H15A6 6 0 0 1 15 18H9A6 6 0 0 1 9 6Z M12 12A3 3 0 1 0 18 12A3 3 0 1 0 12 12Z",
    "node":{"type":"switch","text":"启用配方校验","checked":true}},
  {"key":"panel","group":"布局","groupEn":"layout","name":"面板","scene":"页面布局","sceneEn":"page layout","keywords":["卡片","容器","card","container"],
    "icon":"M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z M3 9H21 M7 6H11",
    "node":{"type":"panel","width":360,"text":"刻蚀区 · 白班","children":[
      {"type":"progress","text":"过站达成率","value":72}
    ]}},
  {"key":"grid","group":"布局","groupEn":"layout","name":"网格","scene":"页面布局","sceneEn":"page layout","keywords":["栅格","矩阵","matrix"],
    "icon":"M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z",
    "node":{"type":"grid","width":480,"columns":2,"children":[
      {"type":"stat","text":"待审变更","value":12},
      {"type":"stat","text":"已发布配方","value":86}
    ]}},
  {"key":"split","group":"布局","groupEn":"layout","name":"分栏","scene":"页面布局","sceneEn":"page layout","keywords":["并排","列","columns","row"],
    "icon":"M3 4H13V20H3Z M17 4H21V20H17Z",
    "node":{"type":"split","width":480,"children":[
      {"type":"search","text":"搜索批次号或机台号","grow":2,"minWidth":220},
      {"type":"select","text":"全部工序","minWidth":136}
    ]}},
  {"key":"sidebar","group":"布局","groupEn":"layout","name":"侧边栏","scene":"网站导航","sceneEn":"website navigation","keywords":["菜单","侧栏","navigation","menu"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M10 4V20 M6 8H7 M6 12H7 M6 16H7",
    "node":{"type":"sidebar","text":"制造门户","items":["工作台","晶圆批次","配方管理","变更审批"],"active":1}},
  {"key":"table","group":"数据","groupEn":"data","name":"表格","scene":"晶圆批次","sceneEn":"wafer lot","keywords":["列表","明细","在制品","过站","MES","WIP","list","records"],
    "icon":"M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z M3 9H21 M3 15H21 M10 3V21",
    "node":{"type":"table","width":520,"columns":["批次号","工序","机台号","状态"],"linkColumn":0,"rows":[["LOT-128","刻蚀","ET-02","加工中"],["LOT-127","薄膜","CVD-01","待进站"],["LOT-126","光刻","LT-03","暂停"],["LOT-125","清洗","CL-01","已出站"]]}},
  {"key":"stat","group":"数据","groupEn":"data","name":"统计卡","scene":"机台OEE","sceneEn":"equipment OEE","keywords":["指标","看板","设备综合效率","kpi","metric"],
    "icon":"M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4Z M7 8H11 M7 16L10 13L13 16L17 11",
    "node":{"type":"stat","text":"ET-02 · 机台 OEE","value":"86.4%"}},
  {"key":"progress","group":"数据","groupEn":"data","name":"进度条","scene":"生产监控","sceneEn":"production monitoring","keywords":["晶圆过站","完成率","比例","percent","monitoring"],
    "icon":"M3 6H9 M17 6H21 M6 11H18A3 3 0 0 1 18 17H6A3 3 0 0 1 6 11Z M13 11V17",
    "node":{"type":"progress","width":320,"text":"晶圆过站达成率","value":72}},
  {"key":"line-chart","group":"数据","groupEn":"data","name":"折线图","scene":"良率分析","sceneEn":"yield analysis","keywords":["趋势","曲线","晶圆测试","CP","trend"],
    "icon":"M3 3V21H21 M6 15L10 10L14 13L20 6",
    "node":{"type":"line-chart","width":440,"text":"近七日 CP 良率（%）","items":["周一","周二","周三","周四","周五","周六","周日"],"values":[96,97,95,94,96,97,98]}},
  {"key":"bar-chart","group":"数据","groupEn":"data","name":"条形图","scene":"缺陷分析","sceneEn":"defect analysis","keywords":["柱状图","排行","晶圆缺陷","ranking"],
    "icon":"M3 3V21H21 M7 6H19 M7 11H14 M7 16H17",
    "node":{"type":"bar-chart","width":400,"text":"晶圆缺陷数（个）","items":["颗粒","划痕","残胶","针孔","其他"],"values":[48,32,21,14,9]}},
  {"key":"data-list","group":"企业","groupEn":"enterprise","name":"批次台账","scene":"晶圆批次","sceneEn":"wafer lot management","keywords":["半导体","数据台账","筛选","分页","表格","查询","在制品","MES","WIP","crud","filter","table","pagination"],
    "icon":"M3 4H21V20H3Z M3 9H21 M3 14H21 M10 9V20",
    "node":{"type":"panel","width":680,"text":"晶圆批次台账","children":[
      {"type":"split","children":[
        {"type":"search","text":"搜索批次号或机台号","grow":2},
        {"type":"select","text":"全部状态","filterColumn":3},
        {"type":"button","text":"新建批次"}
      ]},
      {"type":"table","columns":["批次号","机台号","片数","状态"],"linkColumn":0,"pageSize":2,"rows":[["LOT-128","ET-02","25","加工中"],["LOT-127","CVD-01","25","待进站"],["LOT-126","LT-03","24","暂停"],["LOT-125","CL-01","25","已出站"],["LOT-124","LT-01","20","加工中"],["LOT-123","ET-01","25","待进站"]]},
      {"type":"pagination","text":"共 6 条，每页 2 条","items":["1","2","3"],"active":0}
    ]}},
  {"key":"batch-import","group":"企业","groupEn":"enterprise","name":"批量导入","scene":"晶圆批次","sceneEn":"wafer lot import","keywords":["上传","校验","文件","批次号","MES","csv","upload"],
    "icon":"M4 3H14L20 9V21H4Z M14 3V9H20 M8 15H16 M13 12L16 15L13 18",
    "node":{"type":"modal","width":480,"text":"导入晶圆批次","value":"CSV 必须包含批次号、机台号和晶圆片数。","action":"开始校验","cancel":"取消","children":[
      {"type":"upload","text":"选择批次清单","value":"拖入文件，或点击选择"},
      {"type":"switch","text":"跳过重复批次号","checked":true}
    ]}},
  {"key":"parameter-config","group":"企业","groupEn":"enterprise","name":"配方参数","scene":"刻蚀配方管理","sceneEn":"etch recipe management","keywords":["参数设置","参数配置","表单","工艺参数","功率","腔压","RMS","recipe","settings","form"],
    "icon":"M3 6H7 M11 6H21 M3 17H13 M17 17H21 M7 4H11V8H7Z M13 15H17V19H13Z",
    "node":{"type":"panel","width":520,"text":"刻蚀配方 ET-A · V4 草稿","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"射频功率（W）","value":"520","inputType":"number","required":true},
        {"type":"field","text":"腔压（mTorr）","value":"40","inputType":"number","required":true}
      ]},
      {"type":"switch","text":"与上一版本比对","checked":true},
      {"type":"button","text":"保存草稿","validate":true}
    ]}},
  {"key":"threshold-rule","group":"企业","groupEn":"enterprise","name":"阈值规则","scene":"SPC 监控","sceneEn":"statistical process control","keywords":["膜厚","控制限","失控","预警","告警","SPC","UCL","LCL","alert","limit"],
    "icon":"M3 3V21H21 M3 8H21 M6 17L11 12L15 14L20 5",
    "node":{"type":"drawer","width":400,"text":"SPC · 膜厚告警规则","value":"单点超出控制限时通知值班工程师。","action":"保存规则","cancel":"取消","children":[
      {"type":"field","text":"控制上限 UCL（nm）","value":"103"},
      {"type":"field","text":"控制下限 LCL（nm）","value":"97"},
      {"type":"person-picker","text":"通知对象","items":["陈川","王宁","刘方"],"active":1},
      {"type":"switch","text":"短信提醒","checked":true}
    ]}},
  {"key":"site-header","group":"企业","groupEn":"enterprise","name":"顶部导航","scene":"制造门户","sceneEn":"fab portal","keywords":["半导体","菜单","页头","导航栏","navbar","navigation","menu","website"],
    "icon":"M3 4H21V20H3Z M3 11H21 M6 8H8 M11 8H13 M16 8H18",
    "node":{"type":"split","width":800,"children":[
      {"type":"text","text":"制造门户","size":20,"minWidth":110},
      {"type":"tabs","items":["首页","生产管理","质量监控","厂务中心"],"active":1,"grow":4,"minWidth":340},
      {"type":"button","text":"我的待办","minWidth":108}
    ]}},
  {"key":"site-directory","group":"企业","groupEn":"enterprise","name":"帮助目录","scene":"网站导航","sceneEn":"website navigation","keywords":["文档","树形","搜索","navigation","docs","help","tree"],
    "icon":"M3 4H10L13 7H21V20H3Z M7 12H17 M7 16H14",
    "node":{"type":"panel","width":320,"text":"工艺知识库","children":[
      {"type":"search","text":"搜索文档"},
      {"type":"tree","text":"使用指南","items":["入厂须知","配方管理","版本比对","变更审批","常见问题"],"levels":[0,0,1,1,0],"active":2}
    ]}},
  {"key":"sensor-monitor","group":"企业","groupEn":"enterprise","name":"厂务测点趋势","scene":"厂务监控","sceneEn":"facility monitoring","keywords":["传感器","洁净室","压差","折线图","监控","FMCS","cleanroom","trend","chart"],
    "icon":"M2 12H7L10 4L14 20L17 12H22",
    "node":{"type":"panel","width":560,"text":"光刻区洁净室 · DP-03","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"stat","text":"当前压差","value":"14 Pa"},
        {"type":"stat","text":"预警下限","value":"10 Pa"}
      ]},
      {"type":"line-chart","text":"压差趋势（Pa）","items":["08:00","09:00","10:00","11:00","12:00"],"values":[16,15,13,15,14]}
    ]}},
  {"key":"project-progress","group":"企业","groupEn":"enterprise","name":"机台OEE","scene":"设备监控","sceneEn":"equipment monitoring","keywords":["设备综合效率","时间开动率","进度条","看板","OEE","EAP","dashboard"],
    "icon":"M4 3V21 M7 6H15 M10 12H20 M8 18H17",
    "node":{"type":"panel","width":420,"text":"ET-02 · 白班 OEE","children":[
      {"type":"stat","text":"设备综合效率","value":"86.4%"},
      {"type":"progress","text":"可用率","value":90},
      {"type":"progress","text":"性能效率","value":96},
      {"type":"progress","text":"合格率","value":100}
    ]}},
  {"key":"audit-log","group":"企业","groupEn":"enterprise","name":"审计日志","scene":"审计告警","sceneEn":"audit alerts","keywords":["操作记录","追踪","安全","history","security","activity"],
    "icon":"M4 3H20V21H4Z M8 8H16 M8 12H16 M8 16H13",
    "node":{"type":"panel","width":620,"text":"配方操作审计","children":[
      {"type":"split","children":[
        {"type":"search","text":"搜索操作人或资源"},
        {"type":"date","text":"2027-01-08"}
      ]},
      {"type":"table","columns":["时间","操作人","操作","结果"],"rows":[["10:32","林青","导出 ET-A","拒绝"],["09:21","许然","修订 ET-A","成功"]]}
    ]}},
  {"key":"alert-response","group":"企业","groupEn":"enterprise","name":"告警处置","scene":"厂务告警","sceneEn":"facility alerts","keywords":["压差","洁净室","异常","报警","事件","工单","时间线","FMCS","alarm","incident","timeline"],
    "icon":"M12 3L22 20H2Z M12 9V13 M12 16V17",
    "node":{"type":"drawer","width":420,"text":"厂务告警 AL-206","value":"光刻区 DP-03 压差低于 10 Pa，持续 10 分钟。","action":"确认处置","cancel":"稍后处理","children":[
      {"type":"timeline","text":"事件进展","items":["09:20 压差偏低","09:30 触发告警","09:32 已派单"],"active":2},
      {"type":"field","text":"处理意见","value":"请厂务值班员复核压差和送风状态"}
    ]}},
  {"key":"contract-ledger","group":"内网台账","groupEn":"intranet","name":"校准到期","scene":"量测设备台账","sceneEn":"metrology calibration","keywords":["机台","校准","到期","分页","expiry","calibration"],
    "icon":"M5 3H19V21H5Z M8 8H16 M8 12H13 M12 17L14 19L18 15",
    "node":{"type":"panel","width":580,"text":"本季校准计划","children":[
      {"type":"search","text":"搜索机台号或设备名称"},
      {"type":"table","columns":["机台号","设备名称","截止日期","校准进度"],"pageSize":3,"rows":[["MT-01","膜厚仪","2027-03-04","已校准"],["MT-02","椭偏仪","2027-03-11","已预约"],["MT-03","台阶仪","2027-03-16","待安排"],["MT-04","探针台","2027-03-27","待安排"]]},
      {"type":"pagination","text":"共 4 条，每页 3 条","items":[1,2],"active":0}
    ]}},
  {"key":"asset-loan","group":"内网台账","groupEn":"intranet","name":"借用登记","scene":"资产流转","sceneEn":"asset checkout","keywords":["企业","领用","归还","登记表","loan"],
    "icon":"M3 6H21V20H3Z M9 6V3H15V6 M7 13H17 M14 10L17 13L14 16",
    "node":{"type":"panel","width":476,"text":"粒子计数器 · 借出登记","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"资产编号","value":"LAB-018","required":true,"inputType":"text"},
        {"type":"field","text":"借用人","value":"周舟","required":true},
        {"type":"field","text":"用途","value":"洁净室巡检","options":["洁净室巡检","机台验收","异常复测"]},
        {"type":"field","text":"预计归还","value":"2027-04-16","inputType":"date","required":true}
      ]},
      {"type":"button","text":"登记借出","validate":true}
    ]}},
  {"key":"review-inbox","group":"审批","groupEn":"approval","name":"待办队列","scene":"制造门户","sceneEn":"review inbox","keywords":["工作台","变更审批","批次放行","流程","时限","queue","pending"],
    "icon":"M3 4H21V20H3Z M3 14H8L10 16H14L16 14H21 M9 9L11 11L15 7",
    "node":{"type":"panel","width":560,"text":"我的待审事项","children":[
      {"type":"grid","columns":2,"children":[{"type":"stat","text":"待处理","value":4},{"type":"stat","text":"两小时内到期","value":1}]},
      {"type":"table","columns":["事项","发起人","剩余时长","优先级"],"pageSize":3,"rows":[["配方变更","周舟","35 分钟","紧急"],["批次放行","王宁","3 小时","优先"],["机台复机","程悦","5 小时","普通"],["工艺路线变更","陈川","8 小时","普通"]]},
      {"type":"pagination","text":"共 4 条，每页 3 条","items":[1,2],"active":0}
    ]}},
  {"key":"expense-review","group":"审批","groupEn":"approval","name":"配方复核","scene":"变更审批","sceneEn":"recipe change approval","keywords":["配方参数","版本比对","抽屉","工艺变更","ECN","drawer","audit"],
    "icon":"M4 3H20V21L16 18L12 21L8 18L4 21Z M9 6L12 9L15 6 M8 10H16 M8 13H16 M12 9V16",
    "node":{"type":"drawer","width":432,"text":"配方变更 · ECN-106","value":"周舟 · ET-02 · 刻蚀配方 ET-A","action":"确认通过","cancel":"取消","children":[
      {"type":"steps","text":"当前环节","items":["提交变更","工艺复核","质量审批"],"active":2},
      {"type":"table","columns":["参数","V3","V4"],"rows":[["功率（W）","500","520"],["腔压（mTorr）","42","40"]]},
      {"type":"field","text":"复核意见","value":"参数与验证报告一致"}
    ]}},
  {"key":"return-request","group":"审批","groupEn":"approval","name":"退回补正","scene":"变更审批","sceneEn":"return for edits","keywords":["验证报告","驳回","原因","补件","ECN","reject"],
    "icon":"M9 4L3 10L9 16 M3 10H15Q21 10 21 16V20",
    "node":{"type":"panel","width":396,"text":"退回至申请人 · ECN-106","children":[
      {"type":"field","text":"退回原因","value":"附件不全","options":["附件不全","参数不符","版本错误"],"required":true},
      {"type":"field","text":"补正要求","value":"请补传 V4 验证批量测报告","required":true},
      {"type":"switch","text":"同步通知工艺主管","checked":false},
      {"type":"button","text":"确认退回","validate":true}
    ]}},
  {"key":"quality-profile","group":"数据治理","groupEn":"data governance","name":"质量画像","scene":"机台主数据质检","sceneEn":"equipment data quality","keywords":["数据治理","完整率","重复","缺失","MDM","profiling","quality"],
    "icon":"M4 4V20H20 M8 16V11 M12 16V8 M16 16V12 M15 6L17 8L21 4",
    "node":{"type":"panel","width":460,"text":"机台主数据 · 今日巡检","children":[
      {"type":"grid","columns":2,"children":[{"type":"stat","text":"扫描记录","value":"8,000"},{"type":"stat","text":"异常记录","value":80}]},
      {"type":"progress","text":"记录合格率","value":99},
      {"type":"table","columns":["校验项","异常数","负责人"],"rows":[["机台号重复","16","陈川"],["工区缺失","64","王宁"]]}
    ]}},
  {"key":"column-mapping","group":"数据治理","groupEn":"data governance","name":"字段映射","scene":"晶圆批次接入","sceneEn":"wafer schema mapping","keywords":["数据治理","导入","源字段","MES","ETL","mapping"],
    "icon":"M3 4H9V9H3Z M15 15H21V20H15Z M6 9V17H12 M9 14L12 17L9 20 M13 6H21 M17 3L21 6L17 9",
    "node":{"type":"panel","width":470,"text":"MES 过站记录 · 字段匹配","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"LOT_ID →","value":"批次号","options":["批次号","母批次号"],"required":true},
        {"type":"field","text":"EQP_ID →","value":"机台号","options":["机台号","机群号"],"required":true},
        {"type":"field","text":"OUT_TIME →","value":"出站时间","options":["出站时间","进站时间","忽略"]},
        {"type":"field","text":"QTY →","value":"晶圆片数","options":["晶圆片数","合格片数","忽略"]}
      ]},
      {"type":"switch","text":"隔离无法转换的记录","checked":true},
      {"type":"button","text":"确认映射","validate":true}
    ]}},
  {"key":"mask-policy","group":"数据治理","groupEn":"data governance","name":"脱敏策略","scene":"敏感数据保护","sceneEn":"data masking","keywords":["晶圆批次","批次号","分级","导出","privacy"],
    "icon":"M12 3L20 6V12Q20 18 12 21Q4 18 4 12V6Z M8 12H10 M14 12H16",
    "node":{"type":"panel","width":420,"text":"客户批次号 · 导出策略","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"应用范围","value":"外部协作","options":["外部协作","全员","实习人员"]},
        {"type":"field","text":"显示方式","value":"仅留尾号","options":["仅留尾号","全部隐藏","隐藏中段"]}
      ]},
      {"type":"text","text":"仅留尾号示例：*******6218","size":13},
      {"type":"switch","text":"记录每次导出","checked":true},
      {"type":"button","text":"保存策略","validate":true}
    ]}},
  {"key":"retry-policy","group":"配置","groupEn":"settings","name":"重试策略","scene":"任务配置","sceneEn":"job settings","keywords":["MES","过站同步","失败","间隔","默认值","retry"],
    "icon":"M4 10A8 8 0 1 1 5 16 M4 4V10H10 M12 7V12L15 14",
    "node":{"type":"panel","width":440,"text":"MES 过站同步 · 失败重试","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"重试次数（默认 3）","value":"5","inputType":"number","min":1,"max":10,"required":true},
        {"type":"field","text":"间隔秒数（默认 60）","value":"60","inputType":"number","min":10,"max":600,"required":true}
      ]},
      {"type":"switch","text":"仅在连接超时时重试","checked":true},
      {"type":"button","text":"保存重试策略","validate":true}
    ]}},
  {"key":"digest-settings","group":"配置","groupEn":"settings","name":"简报订阅","scene":"通知配置","sceneEn":"digest settings","keywords":["良率","邮件","定时","email","subscription"],
    "icon":"M3 5H21V19H3Z M3 6L12 13L21 6 M3 19L9 11 M21 19L15 11",
    "node":{"type":"panel","width":390,"text":"良率简报 · 邮件推送","children":[
      {"type":"field","text":"收件邮箱","value":"ops@example.com","required":true,"inputType":"email"},
      {"type":"field","text":"发送计划","value":"工作日 08:30","options":["工作日 08:30","每周一 09:00","每月首日 10:00"]},
      {"type":"switch","text":"附带异常明细","checked":true},
      {"type":"button","text":"保存订阅","validate":true}
    ]}},
  {"key":"notice-board","group":"门户网站","groupEn":"portal","name":"公告中心","scene":"内网门户","sceneEn":"intranet news","keywords":["晶圆厂","厂务","公示","通知","网站","bulletin"],
    "icon":"M3 10V14H7L19 19V5L7 10Z M7 10V14L9 20H6L4 14 M22 10V14",
    "node":{"type":"panel","width":540,"text":"晶圆一厂 · 生产公告","children":[
      {"type":"search","text":"搜索公告标题或发布部门"},
      {"type":"table","columns":["标题","发布部门","日期"],"pageSize":3,"rows":[["超纯水系统检修","厂务部","04-12"],["刻蚀配方版本更新","工艺部","04-11"],["MES 维护窗口调整","信息中心","04-10"],["光刻区机台保养","设备部","04-08"]]},
      {"type":"pagination","text":"共 4 条，每页 3 条","items":[1,2],"active":0}
    ]}},
  {"key":"demo-booking","group":"门户网站","groupEn":"portal","name":"预约演示","scene":"半导体官网","sceneEn":"semiconductor demo request","keywords":["门户","联系","产品","MES","lead","booking"],
    "icon":"M4 6H20V20H4Z M8 3V8 M16 3V8 M4 10H20 M9 15L11 17L16 13",
    "node":{"type":"panel","width":492,"text":"预约晶圆制造系统演示","children":[
      {"type":"text","text":"演示约 30 分钟，会议链接将发送至工作邮箱。","size":13},
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"联系人","value":"","required":true,"inputType":"text"},
        {"type":"field","text":"工作邮箱","value":"","required":true,"inputType":"email"},
        {"type":"field","text":"关注产品","value":"晶圆追溯","options":["晶圆追溯","配方管理","良率分析"]},
        {"type":"field","text":"意向日期","value":"","required":true,"inputType":"date"}
      ]},
      {"type":"button","text":"提交预约","validate":true}
    ]}},
  {"key":"shift-output","group":"工厂","groupEn":"factory","name":"班次产量","scene":"车间看板","sceneEn":"shop floor","keywords":["晶圆","产线","过站","光刻","排产","MES","production"],
    "icon":"M3 20V10L10 6V11L17 7V3H21V20Z M7 15H9 M12 15H14 M17 15H19",
    "node":{"type":"panel","width":480,"text":"光刻区 · 白班","children":[
      {"type":"grid","columns":2,"children":[{"type":"stat","text":"计划（片）","value":800},{"type":"stat","text":"已过站（片）","value":640}]},
      {"type":"progress","text":"班次达成率","value":80},
      {"type":"bar-chart","text":"各时段过站量（片）","items":["08–10 时","10–12 时","12–14 时","14–16 时"],"values":[170,190,110,170]}
    ]}},
  {"key":"line-stop","group":"工厂","groupEn":"factory","name":"停机报修","scene":"机台维修","sceneEn":"downtime ticket","keywords":["刻蚀","真空","故障","派工","maintenance","repair"],
    "icon":"M3 5H21V17H3Z M8 21H16 M12 17V21 M10 9V13 M14 9V13",
    "node":{"type":"panel","width":420,"text":"刻蚀区 · 停机报修","children":[
      {"type":"grid","columns":2,"children":[
        {"type":"field","text":"机台号","value":"ET-06","required":true},
        {"type":"field","text":"故障类别","value":"真空异常","options":["真空异常","传片超时","温控异常"]}
      ]},
      {"type":"person-picker","text":"维修值班员","items":["林青","郑凯","罗阳"],"active":1},
      {"type":"field","text":"现场情况","value":"腔室 B 抽真空超时，机台已停机","required":true},
      {"type":"button","text":"提交维修单","validate":true}
    ]}},
  {"key":"fulfillment-kpi","group":"指标","groupEn":"metrics","name":"良率趋势","scene":"晶圆测试","sceneEn":"wafer test yield","keywords":["良率分析","晶圆良率","折线图","CP","KPI","yield","trend"],
    "icon":"M3 4V20H21 M6 16L10 11L14 13L21 6 M16 6H21V11",
    "node":{"type":"panel","width":474,"text":"晶圆测试 · 本周","children":[
      {"type":"grid","columns":2,"children":[{"type":"stat","text":"CP 良率","value":"96%"},{"type":"stat","text":"较上周","value":"+2 个百分点"}]},
      {"type":"line-chart","text":"近六周良率（%）","items":["W10","W11","W12","W13","W14","W15"],"values":[90,93,92,95,94,96]}
    ]}},
  {"key":"sales-funnel","group":"指标","groupEn":"metrics","name":"测试分档","scene":"良率分析","sceneEn":"yield by bin","keywords":["失效分布","芯片","分档","CP","BIN","die"],
    "icon":"M3 4H21L14 13V19L10 21V13Z M7 9H17",
    "node":{"type":"panel","width":420,"text":"LOT-125 · CP 失效分布","children":[
      {"type":"stat","text":"失效芯片数","value":400},
      {"type":"bar-chart","text":"失效分档（颗）","items":["BIN 2","BIN 3","BIN 4","其他"],"values":[180,120,68,32]}
    ]}},
  {"key":"bom-tree","group":"树表","groupEn":"tree table","name":"物料清单","scene":"机台备件层级","sceneEn":"bill of materials","keywords":["刻蚀机","树表","树形表格","结构","BOM","hierarchy"],
    "icon":"M4 4H10V9H4Z M7 9V19H12 M7 13H12 M12 11H20V15H12Z M12 17H20V21H12Z",
    "node":{"type":"panel","width":540,"text":"刻蚀机 · BOM V3","children":[
      {"type":"text","text":"用量按每套上级组件计","size":13},
      {"type":"table","columns":["物料名称","料号","用量","来源"],"levels":[0,1,2,2,1,2],"rows":[["刻蚀机","M100","1 台","自制"],["反应腔","D110","2 套","自制"],["聚焦环","D111","1 件","外购"],["密封圈","D112","2 件","外购"],["真空系统","S120","1 套","自制"],["干泵","S121","2 台","外购"]]}
    ]}},
  {"key":"budget-tree","group":"树表","groupEn":"tree table","name":"厂务能耗树表","scene":"厂务管理","sceneEn":"facility energy management","keywords":["用电","能耗","分级预算","树形表格","FMCS","energy","hierarchy"],
    "icon":"M3 4H21V20H3Z M3 9H21 M14 9V20 M6 12V17H10 M6 13H10 M17 13H18 M17 17H18",
    "node":{"type":"panel","width":520,"text":"厂务用电 · 本月（MWh）","children":[
      {"type":"progress","text":"用电配额使用率","value":65},
      {"type":"table","columns":["系统","配额","已用","剩余"],"levels":[0,1,2,2,1],"rows":[["晶圆一厂","600","390","210"],["空调系统","480","320","160"],["冷水机组","300","200","100"],["送风机组","180","120","60"],["超纯水系统","120","70","50"]]}
    ]}},
  {"key":"spc-monitor","group":"指标","groupEn":"metrics","name":"SPC 膜厚监控","scene":"统计过程控制","sceneEn":"statistical process control","keywords":["SPC","晶圆量测","过程监控","控制限","越界","膜厚趋势","UCL","CL","LCL","OCAP"],
    "icon":"M3 3V21H21 M6 6H20 M6 18H20 M6 13L10 10L14 14L19 4",
    "node":{"type":"panel","width":560,"text":"SPC · CVD-01 膜厚","children":[
      {"type":"grid","columns":3,"children":[{"type":"stat","text":"下限 LCL","value":"97 nm"},{"type":"stat","text":"中心 CL","value":"100 nm"},{"type":"stat","text":"上限 UCL","value":"103 nm"}]},
      {"type":"line-chart","text":"近六批平均膜厚（nm）","items":["211","212","213","214","215","216"],"values":[99.4,100.2,99.8,101,102.1,103.5]},
      {"type":"table","columns":["批次号","异常","偏差","处置"],"rows":[["LOT-216","超出上限","+0.5 nm","待复测"]]}
    ]}}
];
