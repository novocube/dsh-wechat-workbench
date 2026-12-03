const zh = {
  panel: '微信公众号工作台', phase: '手工入箱 · 第 1 阶段',
  intro: '贴一篇已有的稿件，排好版后，把文字和图片带到微信公众平台。',
  privacy: '仅保留在当前页面；刷新前请下载。工作台不会上传或发布。',
  edit: '编辑稿件', editHint: '先写内容，再生成预览。', example: '载入示例',
  title: '标题', author: '作者', summary: '摘要', body: '正文', optional: '选填',
  titlePlaceholder: '留空时从正文摘取', authorPlaceholder: '例如：新魔方', summaryPlaceholder: '留空时从正文摘取',
  bodyPlaceholder: '在这里粘贴纯文本或 Markdown。', bodyHelp: '支持标题、段落、列表、引用和加粗。原有网页代码、外链图片不会执行或加载。',
  generate: '生成排版与配图', regenerate: '应用修改并重新排版', generating: '正在生成…',
  preview: '手机预览', previewHint: '微信内的最终样式以实际粘贴结果为准。',
  empty: '预览还空着', emptyHint: '贴上正文后，点「生成排版与配图」。',
  statusEditing: '有未应用修改', statusReady: '已排好版', statusEmpty: '待生成',
  staleHint: '下方是上一版预览。应用修改后才能复制或下载。',
  cover: '封面', illustration: '正文配图', coverAlt: '文章封面', illustrationAlt: '正文配图',
  noCover: '暂无封面，可重新生成或上传。', gallery: '配图',
  imageHelp: '支持本地 PNG、JPEG、WebP，单张不超过 {mb} MB；模板图不是 AI 生图。',
  replace: '上传替换', generateCover: '生成模板封面', nextIllustration: '换一张模板配图',
  addIllustration: '生成模板配图', removeIllustration: '移除配图', illustrationRemoved: '已移除正文配图。',
  upload: '上传{asset}', imageWorking: '正在处理图片…',
  position: '正文配图位置', atEnd: '文末', afterBlock: '第 {index} 段后 · {text}',
  placementReset: '原配图段落已变化，配图改放到默认位置，请核对。',
  handoff: '搬到微信公众平台', goToHandoff: '去复制与下载',
  handoffHint: '将下方已有的文字字段和正文分别粘贴到微信。封面单独上传，最后在微信后台手工保存草稿。',
  withIllustration: '正文会附带「在此插入正文配图」提示。粘贴后请在该处上传正文图，并删除提示。',
  copyTitle: '复制标题', copyAuthor: '复制作者', copySummary: '复制摘要', copyBody: '复制排版正文',
  downloadHTML: '下载排版 HTML', downloadCover: '下载封面', downloadIllustration: '下载正文图',
  outputMeta: '文字字段', fallbackTitle: '浏览器没有完成富文本复制',
  fallbackHint: '选中下方正文，再用系统复制快捷键；也可下载排版 HTML 后打开并复制。请勿直接复制 HTML 源码。',
  selectBody: '选中下方正文', selectedBody: '正文已选中，请按系统复制快捷键。', selectionFailed: '无法自动选中，请用鼠标选中正文。',
  copiedRich: '已复制带格式的正文。', copiedText: '已复制。', copyFailed: '复制失败，请选中对应的文字手工复制。',
  downloadStarted: '已请求浏览器下载。', downloadFailed: '无法下载，请检查浏览器设置。',
  photoReplaced: '已换成本地图片。', photoGenerated: '已生成模板图片。',
  coverFailed: '封面未生成，可重试或上传；正文仍可交付。',
  illustrationFailed: '正文图未生成，可重试或上传；正文仍可交付。',
  coverTruncated: '封面上的标题较长，图片内有省略；正文标题保留完整。',
  badImage: '无法使用这张图片。请检查格式、大小或尝试另一张图片。',
  bodyRequired: '请先输入正文。', bodyTooLong: '正文超过本工作台上限，请拆成较短的稿件。',
  fieldCount: '{count} / {limit} 字', overLimit: '超过微信建议上限，手工入箱前请核对。', derived: '未填时从原文摘取，不改正文。',
  marker: '【在此插入正文配图】', htmlFilename: '公众号排版正文.html', language: 'zh-CN',
};

const en = {
  panel: 'WeChat article workbench', phase: 'Manual handoff · Phase 1',
  intro: 'Paste an existing article, format it, then take the text and images to WeChat.',
  privacy: 'This page keeps your draft in memory. Download before refreshing. The workbench never uploads or publishes.',
  edit: 'Edit article', editHint: 'Prepare the text, then generate a preview.', example: 'Load example',
  title: 'Title', author: 'Author', summary: 'Summary', body: 'Body', optional: 'Optional',
  titlePlaceholder: 'Leave blank to extract from the body', authorPlaceholder: 'For example: Novocube', summaryPlaceholder: 'Leave blank to extract from the body',
  bodyPlaceholder: 'Paste plain text or Markdown here.', bodyHelp: 'Supports headings, paragraphs, lists, quotations and bold. Pasted HTML or remote images are not run or loaded.',
  generate: 'Format article and create artwork', regenerate: 'Apply changes and format again', generating: 'Generating…',
  preview: 'Phone preview', previewHint: 'Check the final appearance in the actual WeChat editor.',
  empty: 'No preview yet', emptyHint: 'Paste the body, then format the article.',
  statusEditing: 'Unapplied changes', statusReady: 'Formatted', statusEmpty: 'Not generated',
  staleHint: 'This is the previous preview. Apply changes before copying or downloading.',
  cover: 'Cover', illustration: 'Inline image', coverAlt: 'Article cover', illustrationAlt: 'Inline article illustration',
  noCover: 'No cover yet. Generate or upload one.', gallery: 'Artwork',
  imageHelp: 'Local PNG, JPEG or WebP up to {mb} MB each. Templates are not AI-generated.',
  replace: 'Upload replacement', generateCover: 'Generate template cover', nextIllustration: 'Try another template image',
  addIllustration: 'Generate template image', removeIllustration: 'Remove image', illustrationRemoved: 'Inline image removed.',
  upload: 'Upload {asset}', imageWorking: 'Processing image…',
  position: 'Inline image placement', atEnd: 'End of article', afterBlock: 'After paragraph {index} · {text}',
  placementReset: 'The original paragraph changed. Check the default position now used for the inline image.',
  handoff: 'Take it to WeChat', goToHandoff: 'Copy and download',
  handoffHint: 'Paste the text fields shown below and then the body. Upload the cover and save the draft manually in WeChat.',
  withIllustration: 'The copied body marks where the illustration belongs. Upload it there in WeChat and remove the marker.',
  copyTitle: 'Copy title', copyAuthor: 'Copy author', copySummary: 'Copy summary', copyBody: 'Copy formatted body',
  downloadHTML: 'Download formatted HTML', downloadCover: 'Download cover', downloadIllustration: 'Download inline image',
  outputMeta: 'Text fields', fallbackTitle: 'Rich-text clipboard unavailable',
  fallbackHint: 'Select the formatted body below and use your copy shortcut, or download and open the formatted HTML. Do not copy the HTML source.',
  selectBody: 'Select the body below', selectedBody: 'Body selected. Use your system copy shortcut.', selectionFailed: 'Could not select the body automatically. Select it manually.',
  copiedRich: 'Copied the formatted body.', copiedText: 'Copied.', copyFailed: 'Copy failed. Select the value and copy it manually.',
  downloadStarted: 'Download requested.', downloadFailed: 'Could not download. Check your browser settings.',
  photoReplaced: 'Replaced with a local image.', photoGenerated: 'Template image created.',
  coverFailed: 'Cover creation failed. Retry or upload; the body is still ready.',
  illustrationFailed: 'Inline image creation failed. Retry or upload; the body is still ready.',
  coverTruncated: 'The cover uses a shortened title. The article title is unchanged.',
  badImage: 'This image could not be used. Check its format and size, or try a different image.',
  bodyRequired: 'Enter the article body first.', bodyTooLong: 'The body exceeds the workbench limit. Split it into shorter articles.',
  fieldCount: '{count} / {limit} characters', overLimit: 'Above the WeChat limit. Review before saving there.', derived: 'Blank fields are extracted from the original text.',
  marker: '【Insert inline image here】', htmlFilename: 'wechat-article-body.html', language: 'en',
};

Object.assign(zh, {
  phase: '微信公众号工作台 · 手工交付', heroTitle: '让好内容，', heroAccent: '有好表达。',
  intro: '从一段素材到一篇成稿，用风格、排版与 AI，让你的灵感更进一步。',
  privacy: '稿件和 Token 留在当前页面内存，刷新前请下载稿件。',
  edit: '准备创作素材', editHint: '贴入原文或灵感，保留你的内容价值。',
  bodyPlaceholder: '把你的素材放在这里。\n\n活动预告、产品介绍、新闻通稿，或者一段待整理的想法……',
  preview: '成稿工作区', previewHint: '预览、编辑、继续改进，然后带走。',
  empty: '下一篇好内容，从这里开始', emptyHint: '添加素材，选好风格，生成你的第一版成稿。',
  derived: '未填时由素材生成。',
  apiSettings: 'API 配置', creativeDirection: '定义创作方向', multipleChoice: '可多选', writingStyle: '表达风格', readingAudience: '阅读对象',
  creationMode: '文字创作', localMode: '本地排版', aiMode: 'AI 编排', useAIImages: '同时生成 AI 配图', twoImages: '封面 + 正文图',
  aiPrivacy: '点击生成会将稿件或配图提示发送到所配置的模型服务。请审阅模型生成的事实与表达。',
  localPrivacy: '本地排版保留原文，按所选风格调整版式与两张模板图，无需 API。',
  generateAI: 'AI 编排与生成', materialStep: '添加素材', directionStep: '选择方向', refineStep: '编辑成稿', handoffStep: '复制与交付',
  aiDraft: 'AI 编排', localDraft: '本地排版', editResult: '编辑成稿', resultEditHint: '直接修改这一版成稿，保存后即可复制。左侧仍是原始素材，重新生成会以左侧素材为准。',
  saveResult: '保存成稿修改', cancelEdit: '取消编辑', resultSaved: '已保存成稿，预览与交付内容已同步。',
  aiAssistant: 'AI 编辑助手', chatHint: '围绕当前成稿，说说你想怎么改。', currentArticle: '基于当前成稿', revisionInstruction: '改稿指令',
  chatPlaceholder: '例如：开头更有吸引力，保留技术细节，将全文缩短到 800 字……', sendRevision: '改进成稿',
  shortenPrompt: '精简冗余，保留事实', openingPrompt: '优化开头，更有吸引力', structurePrompt: '优化结构，增加小标题',
  aiReview: '改稿会将当前成稿与指令发送给文字模型。', you: '你', refineDone: '已更新成稿，请核对事实与配图。',
  refining: 'AI 正在改进当前成稿…', aiGenerating: 'AI 正在编排文字与配图…', cancelRequest: '取消请求', requestCancelled: '已取消请求，保留现有稿件。',
  aiImage: 'AI 生图', aiPhotoGenerated: '已生成 AI 图片。', coverFallback: 'AI 封面生成失败，已使用模板封面；可检查图片 API 配置后重试。', illustrationFallback: 'AI 正文图生成失败，已使用模板配图；可检查图片 API 配置后重试。',
  settingsHint: '支持迁移到不同模型服务。保存配置不会发起模型请求。', dshDefaultOn: '文字模型默认使用 DSH 内置配置模型（{provider} · {model}），无需填写 Token；手动填写后以手动配置为准。图像模型默认仍走 ComfyUI 网关。', arkPreset: '使用火山方舟 Plan 预设',
  textModel: '文字与编排', imageModel: '图片生成', protocol: '接口协议', modelID: '文字模型 ID', imageModelID: '图片模型 ID',
  modelPlaceholder: '控制台支持的模型名称或 endpoint ID', tokenPlaceholder: '在这里填写你的 Token，仅本次页面有效',
  reuseToken: '留空沿用文字模型 Token', imageSize: '图片尺寸', imageProtocolHint: '使用独立的 OpenAI Images 兼容接口；Anthropic 文字接口不承担图片生成。',
  tokenPrivacy: 'Token 不会保存到浏览器存储或导出文件，刷新后需重新输入。Base URL、模型与偏好保存在本浏览器。',
  arkPlanHint: '方舟仅使用 Plan 路径，禁止 /api/v3；需要 Agent Plan 专属 Key。', officialDocs: '官方配置文档',
  saveSettings: '保存配置', clearTokens: '清空 Token 输入', close: '关闭', settingsSaved: '已保存 API 配置，尚未发起请求。', settingsMemoryOnly: '浏览器不允许保存设置，当前页面仍可使用。',
  characters: '字', footerHint: '认真创作 · 人工审阅 · 手工交付',
  imageHelp: '模板配图与 AI 生图均可选择；支持上传 PNG / JPEG / WebP，单张不超过 {mb} MB。',
});
Object.assign(en, {
  phase: 'WeChat workbench · Manual handoff', heroTitle: 'Good ideas, ', heroAccent: 'beautifully told.', intro: 'Shape raw material into an article with style, thoughtful layouts and AI.',
  privacy: 'Drafts and Tokens stay in page memory. Download before refreshing.',
  apiSettings: 'API settings', creativeDirection: 'Creative direction', multipleChoice: 'Select multiple', writingStyle: 'Writing style', readingAudience: 'Audience',
  creationMode: 'Writing mode', localMode: 'Local formatting', aiMode: 'AI editing', useAIImages: 'Generate AI artwork', twoImages: 'Cover + illustration',
  aiPrivacy: 'Generating sends your article or image prompt to the configured service. Review model output.', localPrivacy: 'Local mode keeps the original text and styles the layout and template artwork without API calls.',
  generateAI: 'Generate with AI', materialStep: 'Add material', directionStep: 'Choose direction', refineStep: 'Refine article', handoffStep: 'Copy & hand off',
  aiDraft: 'AI edited', localDraft: 'Locally formatted', editResult: 'Edit article', resultEditHint: 'Edit this article and save to update the preview and exports. Regenerating uses the original material on the left.', saveResult: 'Save article changes', cancelEdit: 'Cancel editing', resultSaved: 'Article saved. Preview and exports updated.',
  aiAssistant: 'AI editor', chatHint: 'Tell AI how to improve the current article.', currentArticle: 'Current article', revisionInstruction: 'Revision instructions', chatPlaceholder: 'For example: improve the opening and shorten the article, keeping technical details.', sendRevision: 'Refine article', shortenPrompt: 'Shorten, preserving facts', openingPrompt: 'Improve the opening', structurePrompt: 'Improve headings and structure', aiReview: 'Sends the current article and instruction to your text model.', you: 'You', refineDone: 'Article updated. Review facts and artwork.',
  refining: 'AI is refining the article…', aiGenerating: 'AI is composing the article and artwork…', cancelRequest: 'Cancel request', requestCancelled: 'Request cancelled. Existing article preserved.', aiImage: 'AI artwork', aiPhotoGenerated: 'AI artwork created.', coverFallback: 'AI cover failed. Using a template; check image API settings.', illustrationFallback: 'AI illustration failed. Using a template; check image API settings.',
  settingsHint: 'Switch providers here. Saving settings does not make a model request.', dshDefaultOn: 'Text model defaults to the DSH-configured model ({provider} · {model}); no Token needed. Manual settings take precedence when filled in. Image model still defaults to the ComfyUI gateway.', arkPreset: 'Use Ark Plan preset', textModel: 'Text and composition', imageModel: 'Image generation', protocol: 'Protocol', modelID: 'Text model ID', imageModelID: 'Image model ID', modelPlaceholder: 'Supported model name or endpoint ID', tokenPlaceholder: 'Enter your Token for this page session', reuseToken: 'Leave blank to use the text Token', imageSize: 'Image size', imageProtocolHint: 'Independent OpenAI Images compatible API. Anthropic text APIs do not generate images.', tokenPrivacy: 'Tokens are kept in page memory only. Re-enter after refreshing. URLs, models and preferences are saved in this browser.', arkPlanHint: 'Ark uses Plan paths only, never /api/v3. An Agent Plan Key is required.', officialDocs: 'Official documentation', saveSettings: 'Save settings', clearTokens: 'Clear Token inputs', close: 'Close', settingsSaved: 'Settings saved without sending a request.', settingsMemoryOnly: 'Browser storage unavailable. Settings work for this page only.', characters: 'characters', footerHint: 'Create thoughtfully · Review · Hand off manually',
  imageHelp: 'Choose template or AI artwork, or upload PNG / JPEG / WebP up to {mb} MB.',
});

Object.assign(zh, { articleTopic: '创作主题 / 写作要求', topicHint: 'AI 将围绕主题整理素材', topicPlaceholder: '例如：面向企业管理者，写一篇关于 AI 如何改变客户服务的文章，突出落地价值。', sourceLinks: '参考素材链接', sourceLinkHint: '选填 · 最多 4 个', readSources: '读取素材', sourcePrivacy: '每行一个公开 HTTPS 网页，点击后才读取。主题决定素材的取舍；读取失败可直接粘贴正文。', readingSources: '正在读取参考素材…', removeSource: '移除素材', sourcesRead: '已完成素材读取，请检查来源内容与读取状态。', sourceTruncated: '已截取前 12000 字', viewSource: '查看读取的正文' });
Object.assign(en, { articleTopic: 'Article topic / writing brief', topicHint: 'AI organizes material around your topic', topicPlaceholder: 'For example: how AI changes customer service, for enterprise leaders, focusing on practical value.', sourceLinks: 'Reference links', sourceLinkHint: 'Optional · Up to 4', readSources: 'Read sources', sourcePrivacy: 'One public HTTPS page per line. Read only when clicked. Paste text if a page cannot be read.', readingSources: 'Reading reference material…', removeSource: 'Remove source', sourcesRead: 'Source reading finished. Review the content and reading status.', sourceTruncated: 'First 12,000 characters', viewSource: 'View extracted text' });

Object.assign(zh, {
  generate: '整理正文并生成图文', regenerate: '整理修改并重新生成', formatOriginal: '仅排原文（不改写）', formatOriginalHint: '以左侧素材在本地排版，不调用模型；不增删文字。', layoutOnly: '只排版（文字保持不变）', layoutOnlyHint: '以当前已确认成稿重新排版：标题、作者、摘要和正文逐字保留，不调用模型、不读取左侧素材；封面与正文图使用模板或已上传图片。',
  verbatimDraft: '只排版 · 文字未改动',
  editorialHint: '先读懂素材，再写成文章：AI 会围绕主题去重、理顺逻辑、修正语句并衔接段落，之后再排版与配图。',
  body: '正文素材 / 草稿', bodyPlaceholder: '粘贴草稿、笔记或零散信息，不必先整理成文。\n\nAI 会结合主题、风格和读者，把素材编辑成一篇通顺的公众号文章。',
  bodyHelp: '可贴草稿、片段或 Markdown。主按钮会调用模型整理正文；仅排原文不会改写。',
  aiGenerating: '正在审阅与整理正文，完成后排版与配图…', aiPrivacy: '主按钮会将主题、正文及已读取素材发送给文字模型，整理成稿后再配图。请先填写 API Token，并核对生成内容。',
  localDraft: '仅排原文 · 未经 AI 整理',
});
Object.assign(en, {
  generate: 'Edit draft and create article', regenerate: 'Edit changes and regenerate', formatOriginal: 'Format original (no rewriting)', formatOriginalHint: 'Local layout of the material on the left without model calls; no text is added or removed.', layoutOnly: 'Layout only (text unchanged)', layoutOnlyHint: 'Re-layout from the confirmed article: title, author, summary and body stay character-identical, no model calls and the left material is not read; cover and illustration use templates or uploaded images.',
  verbatimDraft: 'Layout only · text unchanged',
  editorialHint: 'AI reviews rough material, removes repetition, reorganizes the narrative and connects paragraphs around your topic before formatting and artwork.',
  body: 'Source text / rough draft', bodyPlaceholder: 'Paste a rough draft, notes or fragments.\n\nAI will organize and edit them into a coherent article for your topic, style and audience.',
  bodyHelp: 'Rough text, fragments and Markdown are welcome. The main button edits with AI; formatting the original does not rewrite it.',
  aiGenerating: 'Reviewing and editing the draft before formatting and artwork…', aiPrivacy: 'The main button sends the topic, text and extracted sources to your text model for editing before artwork. Configure your API Token and review the output.',
  localDraft: 'Original formatting · No AI editing',
});

Object.assign(zh, {
  showToken: '显示', hideToken: '隐藏', showTokenLabel: '显示{kind}', hideTokenLabel: '隐藏{kind}', textToken: '文字 Token', imageToken: '图片 Token',
  savedTokenPlaceholder: '已保存；留空保留原 Token，输入新值才替换', tokenStoredHint: '已保存到 DSH 凭据存储。此处留空会保留，更新与重启后仍可使用。', tokenInputHint: '可切换显示检查本次输入，保存后由 DSH 保管。',
  reuseTextToken: '图片沿用文字 Token', tokenPlaceholder: '填写后保存到 DSH，后续更新无需重填', reuseToken: '输入独立图片 Token',
  tokenPrivacy: 'Token 独立保存于 DSH 凭据存储，更新不会覆盖。输入框不自动回填已存密钥，留空保留；显示按钮仅展示本次输入。',
  privacy: '稿件保留在当前页；API 配置及 Token 由 DSH 独立保存。', settingsSaved: 'API 配置已保存；后续更新会沿用已有 Token，未发起模型请求。',
  clearTokens: '清空本次输入', savingSettings: '正在保存…', settingsMemoryOnly: '浏览器偏好无法保存，API 配置仍由 DSH 独立保管。',
});
Object.assign(en, {
  showToken: 'Show', hideToken: 'Hide', showTokenLabel: 'Show {kind}', hideTokenLabel: 'Hide {kind}', textToken: 'text Token', imageToken: 'image Token',
  savedTokenPlaceholder: 'Saved; leave blank to keep, enter a new value to replace', tokenStoredHint: 'Stored in DSH credentials and retained across updates and restarts. Leave blank to keep it.', tokenInputHint: 'Show or hide this input to check it. DSH stores it when you save.',
  reuseTextToken: 'Use text Token for images', tokenPlaceholder: 'Save in DSH; no re-entry needed after updates', reuseToken: 'Enter a separate image Token',
  tokenPrivacy: 'Tokens are stored separately in DSH credentials. Updates do not overwrite them. Saved secrets are not filled into inputs; blank keeps the saved value. Show applies to this input only.',
  privacy: 'Drafts stay in this page. DSH separately stores API settings and Tokens.', settingsSaved: 'API settings saved. Future updates retain Tokens. No model request was made.', clearTokens: 'Clear current inputs', savingSettings: 'Saving…', settingsMemoryOnly: 'Browser preferences cannot be saved. DSH still stores API settings separately.',
});

Object.assign(zh, { saveAndTest: '保存并测试连接', testingConnection: '正在测试连接…', connectionPassed: '模型连接成功 · {model} · {ms} ms' });
Object.assign(en, { saveAndTest: 'Save and test connection', testingConnection: 'Testing connection…', connectionPassed: 'Model connected · {model} · {ms} ms' });

Object.assign(zh, {
  editResult: '图文编辑', visualMode: '图文编辑', markdownMode: 'Markdown', articleBody: '文章正文', visualArticleBody: '可视图文正文', textFormatting: '正文格式', boldText: '加粗', headingText: '小标题', listText: '列表', quoteText: '引用', paragraphText: '正文',
  resultEditHint: '直接编辑图文，支持加粗、小标题、列表和引用；可替换配图、调整位置。保存会一起应用文字与图片，取消会恢复原稿。重新生成仍以左侧素材为准。',
});
Object.assign(en, {
  editResult: 'Edit text & images', visualMode: 'Visual editor', markdownMode: 'Markdown', articleBody: 'Article body', visualArticleBody: 'Visual article body', textFormatting: 'Text formatting', boldText: 'Bold', headingText: 'Heading', listText: 'List', quoteText: 'Quote', paragraphText: 'Paragraph',
  resultEditHint: 'Edit text, formatting, artwork and image placement together. Save applies all changes; cancel restores the original article. Regeneration still uses the source material on the left.',
});

Object.assign(zh,{
  headerAnimation:'标题下方轮播动图',animationStyle:'白底 · 黑蓝字 · 纵向轮播',animationHint:'两句话各停留约 2 秒，上句滚出、下句滚入，循环播放。此处生成真正的 GIF，不调用模型。',animationFirst:'第 1 句',animationSecond:'第 2 句',generateAnimation:'生成轮播 GIF',updateAnimation:'更新轮播 GIF',removeAnimation:'移除轮播动图',downloadAnimation:'下载轮播 GIF',animationAlt:'标题下方两句话纵向轮播动图',animationHandoff:'正文最前方会标记轮播动图位置。请下载 GIF，在微信标题、作者下方上传该动图并删除标记；播放效果需在微信后台预览核对。',animationSaved:'轮播 GIF 已生成，位于标题、作者下方；可下载后上传到微信。',animationRemoved:'已移除标题下方轮播动图。',animationNeedsLines:'请在“标题下方轮播动图”填写两句话，再生成 GIF。',generationProgress:'生成进度',realStages:'实际执行阶段',stage_review:'审阅与整理正文',stage_layout:'排版正文',stage_cover:'生成封面',stage_illustration:'生成正文图',stage_artwork:'生成模板配图',stage_animation:'生成轮播 GIF',stage_done:'已完成',waitedSeconds:'已等待 {seconds} 秒',modelWaiting:'正在等待文字模型返回；完成后进入排版与配图',animationFrames:'已编码 {completed}/{total} 帧',
});
Object.assign(en,{
  headerAnimation:'Carousel below title',animationStyle:'White · Navy · Vertical',animationHint:'Each line holds for 2 seconds, then scrolls up in a loop. Creates a real GIF locally.',animationFirst:'Line 1',animationSecond:'Line 2',generateAnimation:'Generate GIF',updateAnimation:'Update GIF',removeAnimation:'Remove GIF',downloadAnimation:'Download carousel GIF',animationAlt:'Two-line vertical carousel GIF below the title',animationHandoff:'Download and upload the GIF at the first marker below the title and author in WeChat; check playback there.',animationSaved:'Carousel GIF generated below the title and author.',animationRemoved:'Carousel removed.',animationNeedsLines:'Enter two lines in the carousel controls, then generate the GIF.',generationProgress:'Generation progress',realStages:'Actual processing stages',stage_review:'Edit article',stage_layout:'Format article',stage_cover:'Create cover',stage_illustration:'Create illustration',stage_artwork:'Create template artwork',stage_animation:'Encode carousel GIF',stage_done:'Done',waitedSeconds:'Elapsed {seconds}s',modelWaiting:'Waiting for the text model; layout and artwork follow',animationFrames:'Encoded {completed}/{total} frames',
});
Object.assign(zh,{
  draftLibrary:'本地草稿箱',localDraftLabel:'当前草稿',draftSaving:'正在保存草稿…',draftLoading:'正在打开草稿…',draftUnsaved:'有未保存更改',draftSavedAt:'已保存 · {time}',draftNotSaved:'尚未保存',saveDraft:'保存草稿',saveDraftAsNew:'另存为新草稿',draftFinishEdit:'图文编辑中，请先保存成稿修改或取消编辑，再保存到草稿箱。',draftPrivacy:'草稿保存在本机 DSH，包含素材、图文和 GIF，更新后可恢复；不保存 API 配置或 Token。',refreshDrafts:'刷新列表',draftLibraryLoading:'正在读取草稿箱…',draftLibraryEmpty:'暂无草稿。填写素材或生成文章后，可点击“保存草稿”。',draftName:'草稿名称',confirmRenameDraft:'保存名称',cancelDraftAction:'取消',currentDraft:'当前',draftHasArticle:'含成稿与配图',draftMaterialsOnly:'素材草稿',openDraft:'打开',renameDraft:'重命名',deleteDraft:'删除',confirmDeleteDraft:'确定删除“{name}”？删除后当前编辑内容仍会保留。',confirmOpenDraft:'当前有未保存更改。打开“{name}”前，可以先保存当前内容。',saveThenOpenDraft:'保存后打开',discardThenOpenDraft:'直接打开',confirmDeleteDraftButton:'确认删除',draftSaved:'草稿已保存到本机 DSH。',draftOpened:'已恢复草稿，配图与 GIF 已一并载入。',draftDeleted:'已删除存档，当前编辑内容仍保留。',privacy:'未保存内容留在当前页；保存草稿后可在本机恢复。API 配置及 Token 由 DSH 单独保管。',
});
Object.assign(en,{
  draftLibrary:'Local drafts',localDraftLabel:'Current draft',draftSaving:'Saving draft…',draftLoading:'Opening draft…',draftUnsaved:'Unsaved changes',draftSavedAt:'Saved · {time}',draftNotSaved:'Not saved',saveDraft:'Save draft',saveDraftAsNew:'Save as new draft',draftFinishEdit:'Save article edits or cancel editing before saving a draft.',draftPrivacy:'Stored locally in DSH, including sources, artwork and GIF. API settings and Tokens are excluded.',refreshDrafts:'Refresh',draftLibraryLoading:'Loading drafts…',draftLibraryEmpty:'No saved drafts yet.',draftName:'Draft name',confirmRenameDraft:'Save name',cancelDraftAction:'Cancel',currentDraft:'Current',draftHasArticle:'Article and artwork',draftMaterialsOnly:'Source materials',openDraft:'Open',renameDraft:'Rename',deleteDraft:'Delete',confirmDeleteDraft:'Delete “{name}”? Current editing content will be kept.',confirmOpenDraft:'There are unsaved changes. Save the current content before opening “{name}”?',saveThenOpenDraft:'Save and open',discardThenOpenDraft:'Open directly',confirmDeleteDraftButton:'Confirm delete',draftSaved:'Draft saved locally in DSH.',draftOpened:'Draft restored with artwork and GIF.',draftDeleted:'Saved draft deleted. Current content kept.',privacy:'Save drafts to restore them locally. DSH separately stores API settings and Tokens.',
});
Object.assign(zh,{
  copyComplete:'一键复制完整图文',copyBody:'复制文字与插图标记',copiedComplete:'已复制完整图文，包含标题、作者、图片及 GIF；粘贴后请核对。',preparingComplete:'正在准备完整图文…',handoffHint:'一键复制包含标题、作者和内嵌图片的完整图文，或下载可离线打开的 HTML。公众号可能过滤粘贴图片，请在后台预览核对；封面也可单独上传。',withIllustration:'完整图文复制与 HTML 已含实际正文图；“复制文字与插图标记”保留手工上传位置。',animationHandoff:'完整图文与 HTML 已含轮播 GIF；若微信过滤粘贴图片，请下载 GIF 在标题、作者下方上传，并在后台预览核对。',
});
Object.assign(en,{copyComplete:'Copy complete article',copyBody:'Copy text with image markers',copiedComplete:'Complete article copied with title, author, artwork and GIF. Check after pasting.',preparingComplete:'Preparing complete article…',handoffHint:'Copy the complete article or download offline HTML with embedded images. Verify pasted images in WeChat; upload the cover separately if needed.',withIllustration:'Complete copy and HTML include the actual illustration. Text-and-marker copy is available for manual upload.',animationHandoff:'Complete copy and HTML include the GIF. If WeChat filters it, upload the downloaded GIF below the title and author and check playback.'});
Object.assign(zh,{
  configUnavailable:'暂时未载入已保存的 API 配置',configUnavailableHint:'可以先编辑素材或使用“仅排原文”。重试连接不会改动已保存的配置。',draftsUnavailable:'暂时未载入草稿列表',draftsUnavailableHint:'可以继续编辑当前内容，稍后再试。已有草稿不会被覆盖。',retryService:'重试连接',retryingService:'正在重试…',connectionDetails:'查看连接信息',connectionUnavailable:'暂时未连接到工作台服务。',connectionAuthentication:'当前登录状态需要刷新。',connectionTimeout:'本次连接等待超时。',
});
Object.assign(en,{
  configUnavailable:'Saved API settings have not loaded yet',configUnavailableHint:'You can edit materials or format the original text. Retrying keeps saved settings intact.',draftsUnavailable:'Draft list has not loaded yet',draftsUnavailableHint:'You can keep editing and try again later. Saved drafts will not be overwritten.',retryService:'Retry connection',retryingService:'Retrying…',connectionDetails:'Connection details',connectionUnavailable:'Workbench service is temporarily unavailable.',connectionAuthentication:'Sign-in needs refreshing.',connectionTimeout:'The connection timed out.',
});
Object.assign(zh,{
  editHistory:'编辑历史',undoEdit:'撤销',redoEdit:'重做',uploadMorePhotos:'上传更多正文图',uploadManyPhotos:'上传多张正文图',photoCount:'正文图 {count}/12',extraPhoto:'正文配图 {index}',replaceExtraPhoto:'替换正文配图 {index}',extraPhotoPosition:'正文配图 {index} 的位置',
  animationStyle:'多句文字 / 多张图片 · 循环轮播',animationHint:'支持 2–8 页文字或图片，选择样式与停留时间，再点击生成/更新应用到文章。图片按原比例完整显示，生成真实 GIF。',animationAlt:'标题下方轮播动图',carouselMode:'轮播内容',carouselText:'文字轮播',carouselImages:'图片轮播',carouselStyle:'视觉样式',carouselHold:'每页停留',carousel_minimal:'极简白底',carousel_editorial:'浅色卡片',carousel_midnight:'深蓝画报',carouselLine:'第 {index} 句',removeCarouselLine:'删除第 {index} 句',addCarouselLine:'添加一句',uploadCarouselImages:'上传轮播图片',carouselMaxImages:'最多上传 8 张轮播图片。',carouselCaption:'第 {index} 张说明（选填）',removeCarouselImage:'删除第 {index} 张轮播图片',carouselImageHint:'支持 2–8 张 PNG/JPEG/WebP，每张不超过 8 MiB；可调整顺序，图片不拉伸、不裁掉主体。',animationNeedsLines:'请填写 2–8 句话，或切换图片模式上传图片，再生成 GIF。',resultEditHint:'直接编辑文字、表格和多张配图，支持撤销/重做（Cmd/Ctrl+Z）。保存会一起应用文字、图片和轮播；取消恢复原稿。重新生成仍以左侧素材为准。',bodyHelp:'支持标题、段落、列表、引用、加粗和 Markdown 表格。网页代码不会执行，外链图片不会自动加载。',
});
Object.assign(en,{
  editHistory:'Edit history',undoEdit:'Undo',redoEdit:'Redo',uploadMorePhotos:'Upload more article images',uploadManyPhotos:'Upload multiple article images',photoCount:'Article images {count}/12',extraPhoto:'Article image {index}',replaceExtraPhoto:'Replace article image {index}',extraPhotoPosition:'Position of article image {index}',animationStyle:'Multiple text or image slides',animationHint:'Use 2–8 text or image slides, choose a style and hold duration, then generate a real looping GIF.',animationAlt:'Carousel GIF below the title',carouselMode:'Content',carouselText:'Text slides',carouselImages:'Image slides',carouselStyle:'Style',carouselHold:'Hold duration',carousel_minimal:'Minimal white',carousel_editorial:'Light editorial',carousel_midnight:'Midnight blue',carouselLine:'Line {index}',removeCarouselLine:'Remove line {index}',addCarouselLine:'Add a line',uploadCarouselImages:'Upload carousel images',carouselMaxImages:'At most 8 carousel images.',carouselCaption:'Caption {index} (optional)',removeCarouselImage:'Remove carousel image {index}',carouselImageHint:'2–8 PNG/JPEG/WebP files, up to 8 MiB each. Reorder slides; images keep their full aspect ratio.',animationNeedsLines:'Enter 2–8 lines or upload images before generating a GIF.',resultEditHint:'Edit text, tables and images. Undo/redo with Cmd/Ctrl+Z. Save applies text and media together; cancel restores the article.',bodyHelp:'Supports headings, paragraphs, lists, quotes, bold and Markdown tables. HTML does not execute and remote images do not load.',
});
Object.assign(zh,{
  imageBackend:'图片后端',imageBackendComfy:'ComfyUI 集群网关（与媒体工作台同一方法，推荐）',imageBackendOpenAI:'OpenAI Images 兼容接口',
  imageGatewayHint:'提交 ComfyUI 文生图任务到集群网关，自动排队、生成并取回图片；Token 与根证书留空即用集群默认权限，网关不可达时可切换到 OpenAI Images 后端。',
  imageGateway:'图片网关地址',gatewayToken:'网关 Token',gatewayTokenPlaceholder:'留空使用集群默认权限，填写后保存到 DSH',
  imageEngine:'图片引擎','engine_qwen21-turbo':'Qwen-Image 2.1 Turbo · 最快','engine_qwen21':'Qwen-Image 2.1 精绘 · 细节','engine_h3-image':'MiniMax H3-Image · 中文字/4K','engine_zimage-turbo':'Z-Image Turbo · 轻量',
  imageAspect:'图片画幅',imageCaPath:'集群根证书路径（选填）',imageCaPlaceholder:'网关证书不受信任时填写根证书文件路径',
  gatewayOnline:'图片网关可用 · {count} 个实例',gatewayOffline:'图片网关暂不可用：{detail}，可检查网关地址或切换图片后端',
});
Object.assign(en,{
  imageBackend:'Image backend',imageBackendComfy:'ComfyUI cluster gateway (same as Media Workbench, recommended)',imageBackendOpenAI:'OpenAI Images compatible API',
  imageGatewayHint:'Submits ComfyUI text-to-image jobs to the cluster gateway, then queues, generates and fetches the result automatically. Leave Token and CA path blank to use the cluster default access; switch to the OpenAI Images backend when the gateway is unreachable.',
  imageGateway:'Gateway URL',gatewayToken:'Gateway Token',gatewayTokenPlaceholder:'Blank uses cluster default access; entered values are stored in DSH',
  imageEngine:'Image engine','engine_qwen21-turbo':'Qwen-Image 2.1 Turbo · fastest','engine_qwen21':'Qwen-Image 2.1 · detailed','engine_h3-image':'MiniMax H3-Image · Chinese text/4K','engine_zimage-turbo':'Z-Image Turbo · lightweight',
  imageAspect:'Image aspect',imageCaPath:'Cluster CA path (optional)',imageCaPlaceholder:'Path to the cluster root CA when the gateway certificate is untrusted',
  gatewayOnline:'Image gateway online · {count} instances',gatewayOffline:'Image gateway unavailable: {detail}. Check the gateway URL or switch image backend.',
});

Object.assign(zh, {
  titlePlaceholder:'可以留空，生成后挑选推荐标题',authorPlaceholder:'选填，稍后也可以补充',summaryPlaceholder:'可以留空，生成后自动填入',
  titleOptionalHint:'选填。生成后可选择推荐标题，也可以参考推荐自拟一个。',authorOptionalHint:'选填，可以空着。之后在图文编辑中补充，不会自动编造署名。',summaryOptionalHint:'选填。留空会据最终正文生成并自动填到这里；手填内容优先。',
  topicHint:'主题、正文、链接或图片说明至少提供一项',sourceLinkHint:'选填 · 有参考链接再添加',editHint:'提供主题、文字、链接或图片素材即可开始，其他选项可以留空。',
  bodyHelp:'选填。可只提供主题、链接或图片说明；正文支持 Markdown 表格等格式。代码不会执行，外链图片不会自动加载。',
  imageMaterials:'图片素材',uploadMaterialImages:'上传图片素材',materialImageHint:'生成前也能添加原图。支持 8 张 PNG/JPEG/WebP，单张 8 MiB、合计 16 MiB；默认放入正文，可稍后调整位置。',materialImageNumber:'素材图 {index}',removeMaterialImage:'删除素材图 {index}',materialCaption:'图片说明（选填）',materialCaptionNumber:'素材图 {index} 的说明',materialCaptionPlaceholder:'这张图展示了什么？哪些信息与文章主题有关？',useMaterialInArticle:'采用为正文配图',visualReference:'让文字模型理解图片',visualReferenceOnHint:'点击生成时会把图片发送到当前文字模型，需模型支持视觉；失败时不会自动切换模型。',visualReferenceOffHint:'默认只将说明文字用于写作，图片留在本机作为配图。不开读图时，请补主题或图片说明。',materialsUploaded:'图片素材已加入，可填写说明后生成。',minimumMaterialHint:'至少添加主题、正文、有效链接正文或图片说明之一；也可以上传图片并开启模型读图。',
  titleSuggestions:'推荐标题',titleSuggestionHint:'点击采用一个标题，或参考推荐自己写。仅同步标题与模板封面，不重写正文。',customTitle:'根据推荐自拟标题',applyTitle:'使用这个标题',titleApplied:'标题与成稿已同步。',titleNeedsCurrent:'先应用素材修改，或结束当前编辑，再更换标题。',
  lessAITone:'生成后整理中文表达，减少 AI 腔',lessAIToneHint:'内置 MIT 许可 Humanizer-zh，使用同一文字模型再审校一次，保留事实与文体；可关闭。仅排原文不调用。',writingReviewed:'已完成中文文风审校 · Humanizer-zh',writingReviewFailed:'中文文风审校未完成，已保留初稿',beforeWritingReview:'整理前初稿',stage_review:'正在整理正文与审校中文表达',modelWaiting:'正在等待文字模型；启用文风审校时会再处理一次',useUploadedMaterials:'加入左侧已上传的素材图',
});
Object.assign(en, {
  titlePlaceholder:'Optional: choose a suggested title after generation',authorPlaceholder:'Optional, add later',summaryPlaceholder:'Optional: filled automatically after generation',titleOptionalHint:'Leave blank to choose a recommended title after generation.',authorOptionalHint:'Optional. Add later in the article editor; no author is invented.',summaryOptionalHint:'Generated from the final body and filled here. Handwritten summaries take priority.',topicHint:'Provide a topic, text, source or image caption',sourceLinkHint:'Optional reference links',editHint:'Start with a topic, text, links or image material. Other fields can stay blank.',
  imageMaterials:'Image material',uploadMaterialImages:'Upload image material',materialImageHint:'Up to 8 PNG/JPEG/WebP images, 8 MiB each and 16 MiB total. Originals can be included in the article.',materialImageNumber:'Material image {index}',removeMaterialImage:'Remove material image {index}',materialCaption:'Caption (optional)',materialCaptionNumber:'Caption for material image {index}',materialCaptionPlaceholder:'What does this image show and how is it relevant?',useMaterialInArticle:'Include in article',visualReference:'Let the text model read images',visualReferenceOnHint:'Generation sends images to the current text model, which must support vision. The model is never switched automatically.',visualReferenceOffHint:'Only captions are sent by default. Add a topic or caption; original images stay local.',materialsUploaded:'Images added. Add captions and generate.',minimumMaterialHint:'Provide a topic, body, readable source, image caption, or enable vision for uploaded images.',titleSuggestions:'Suggested titles',titleSuggestionHint:'Choose a title or write your own. Updates only the title and template cover.',customTitle:'Write your own title',applyTitle:'Use this title',titleApplied:'Article title updated.',titleNeedsCurrent:'Apply source changes or finish editing before changing titles.',lessAITone:'Review Chinese prose after generation',lessAIToneHint:'Bundled MIT Humanizer-zh uses the same model for a second editorial pass. Original-format mode skips it.',writingReviewed:'Chinese prose reviewed · Humanizer-zh',writingReviewFailed:'Prose review incomplete; first draft preserved',beforeWritingReview:'Draft before review',stage_review:'Composing and reviewing prose',modelWaiting:'Waiting for the text model; prose review adds one pass',useUploadedMaterials:'Add uploaded material images',
});

export const dictionaries = { zh, en };
export const examples = {
  zh: {
    title: '下周一，来 AIR 工作坊做个插件', author: '', summary: '',
    body: '11 月 30 日（周一）15:30–17:30，我们在大会议室举行 Mini Hackathon #01。带上一个你工作中真想解决的问题，在 AIR-DSH 上把它做成能用的插件。\n\n## 下午怎么过\n- **15:30** 开场介绍\n- **15:40** 分组开发、测试\n- **16:20** 实机演示，不做 PPT\n\n> 题目不用大。让同事明天就能用，比功能多更重要。\n\n建议带上笔记本和一份可用于演示的脱敏材料。',
  },
  en: {
    title: 'Build a plugin at the AIR workshop', author: '', summary: '',
    body: 'On Monday, November 30, from 15:30 to 17:30, join Mini Hackathon #01 in the main meeting room. Bring one real work problem and turn it into a usable AIR-DSH plugin.\n\n## Schedule\n- **15:30** Welcome\n- **15:40** Build and test as a team\n- **16:20** Live demos, no slides required\n\n> Pick something a colleague can use tomorrow.\n\nBring a laptop and a sample cleared for the demo.',
  },
};
