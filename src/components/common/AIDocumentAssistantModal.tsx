import React, { useState, useEffect } from 'react';

import { Modal, Radio, Button, Spin, Typography, Alert, message } from 'antd';

import {

  FileTextOutlined,

  ExpandOutlined,

  EditOutlined,

  BulbOutlined,

  CheckCircleOutlined,

  RocketOutlined,

} from '@ant-design/icons';

import { aiService } from '@/services';



const { Text, Paragraph } = Typography;



export type AIAssistantType = 'outline' | 'expand' | 'optimize' | 'example';



export interface AIDocumentAssistantModalProps {

  visible: boolean;

  type: AIAssistantType;

  onClose: () => void;

  currentTitle: string;

  currentContent: string;

  onApply: (generatedText: string, mode: 'replace' | 'append') => void;

}



export const AIDocumentAssistantModal: React.FC<AIDocumentAssistantModalProps> = ({

  visible,

  type,

  onClose,

  currentTitle,

  currentContent,

  onApply,

}) => {

  // 选项状态

  const [outlineLevel, setOutlineLevel] = useState<number>(2);

  const [expansionType, setExpansionType] = useState<string>('detail');

  const [optimizationTarget, setOptimizationTarget] = useState<string>('readability');

  const [exampleType, setExampleType] = useState<string>('code');



  // 生成状态

  const [generating, setGenerating] = useState(false);

  const [generatedResult, setGeneratedResult] = useState<string | null>(null);

  const [applyMode, setApplyMode] = useState<'replace' | 'append'>('append');



  // 当弹窗打开或类型改变时重置

  useEffect(() => {

    if (visible) {

      setGeneratedResult(null);

      setGenerating(false);

      // 大纲默认替换全文，其他功能默认追加到文末

      setApplyMode((type === 'outline' || type === 'optimize') ? 'replace' : 'append');

    }

  }, [visible, type]);



  // 配置项映射

  const modalConfig = {

    outline: {

      title: 'AI 生成文档大纲',

      icon: <FileTextOutlined style={{ color: '#2563eb' }} />,

      desc: '基于文档标题或当前内容，由大模型梳理并生成层级清晰的结构化大纲。',

    },

    expand: {

      title: 'AI 扩展内容',

      icon: <ExpandOutlined style={{ color: '#10b981' }} />,

      desc: '深入扩充现有段落或全文，丰富内容广度与专业深度。',

    },

    optimize: {

      title: 'AI 优化表达',

      icon: <EditOutlined style={{ color: '#f59e0b' }} />,

      desc: '润色文字表述，改善段落句式，增强逻辑连贯性与专业度。',

    },

    example: {

      title: 'AI 添加示例',

      icon: <BulbOutlined style={{ color: '#8b5cf6' }} />,

      desc: '在文档核心要点处补充具象化示例，提升可读性与实操参考价值。',

    },

  }[type];



  // 触发生成

  const handleGenerate = async () => {

    const textToProcess = currentContent.trim() || currentTitle.trim();

    if (!textToProcess) {

      message.warning('请先输入文档标题或正文内容，AI 才能进行分析加工。');

      return;

    }



    setGenerating(true);

    setGeneratedResult(null);



    try {

      let rawResult: any = '';

      if (type === 'outline') {

        rawResult = await aiService.generateDocOutline({

          content: textToProcess,

          level: outlineLevel,

        });

      } else if (type === 'expand') {

        rawResult = await aiService.expandDocContent({

          content: currentContent.trim() || currentTitle,

          expType: expansionType,

        });

      } else if (type === 'optimize') {

        rawResult = await aiService.optimizeDocContent({

          content: currentContent.trim() || currentTitle,

          target: optimizationTarget,

        });

      } else if (type === 'example') {

        rawResult = await aiService.addDocExample({

          content: currentContent.trim() || currentTitle,

          expType: exampleType,

        });

      }



      const text = typeof rawResult === 'string'

        ? rawResult

        : (rawResult?.content || rawResult?.message || '');



      if (text && text.trim()) {

        setGeneratedResult(text.trim());

        message.success('AI 已生成完毕，您可以预览并确认应用！');

      } else {

        message.error('生成内容为空，请稍后重试或调整参数。');

      }

    } catch (e: any) {

      console.error('AI生成失败:', e);

      message.error(e?.message || '生成失败，请检查AI服务状态并重试。');

    } finally {

      setGenerating(false);

    }

  };



  // 应用到正文

  const handleConfirmApply = () => {

    if (!generatedResult) return;

    onApply(generatedResult, applyMode);

    message.success('已成功应用到文档编辑区！');

    onClose();

  };



  return (

    <Modal

      open={visible}

      onCancel={generating ? undefined : onClose}

      title={

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px' }}>

          {modalConfig.icon}

          <span>{modalConfig.title}</span>

        </div>

      }

      width={640}

      footer={

        generatedResult ? (

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

            <Radio.Group

              size="small"

              value={applyMode}

              onChange={(e) => setApplyMode(e.target.value)}

            >

              <Radio value="append">追加到文末</Radio>

              <Radio value="replace">替换全文</Radio>

            </Radio.Group>

            <div>

              <Button onClick={() => setGeneratedResult(null)} style={{ marginRight: '8px' }}>

                重新选择配置

              </Button>

              <Button type="primary" icon={<CheckCircleOutlined />} onClick={handleConfirmApply}>

                应用到正文

              </Button>

            </div>

          </div>

        ) : (

          <div>

            <Button onClick={onClose} disabled={generating} style={{ marginRight: '8px' }}>

              取消

            </Button>

            <Button

              type="primary"

              icon={<RocketOutlined />}

              loading={generating}

              onClick={handleGenerate}

            >

              开始生成

            </Button>

          </div>

        )

      }

    >

      <div style={{ padding: '8px 0' }}>

        <Alert

          message={modalConfig.desc}

          type="info"

          showIcon

          style={{ marginBottom: '16px', borderRadius: '6px' }}

        />



        {/* 正在生成时的过程提示 */}

        {generating && (

          <div

            style={{

              textAlign: 'center',

              padding: '40px 20px',

              background: '#f8fafc',

              borderRadius: '8px',

              border: '1px dashed #cbd5e1',

            }}

          >

            <Spin size="large" />

            <div style={{ marginTop: '16px', fontWeight: 600, color: '#1e293b' }}>

              🤖 AI 写作助手正在为您生成专业内容...

            </div>

            <div style={{ marginTop: '8px', fontSize: '12px', color: '#64748b' }}>

              正在深度理解文档逻辑并组织语言，通常需要 3~8 秒，请耐心等待，勿关闭窗口。

            </div>

          </div>

        )}



        {/* 生成完成后的预览 */}

        {!generating && generatedResult && (

          <div>

            <div style={{ marginBottom: '8px', fontWeight: 600, color: '#10b981', display: 'flex', alignItems: 'center', gap: '6px' }}>

              <CheckCircleOutlined /> 生成成功预览：

            </div>

            <div

              style={{

                maxHeight: '320px',

                overflowY: 'auto',

                padding: '12px 16px',

                background: '#f8fafc',

                borderRadius: '8px',

                border: '1px solid #e2e8f0',

                fontSize: '13px',

                lineHeight: '1.6',

                whiteSpace: 'pre-wrap',

                fontFamily: 'monospace',

              }}

            >

              {generatedResult}

            </div>

          </div>

        )}



        {/* 未生成时的参数配置层（选择层面） */}

        {!generating && !generatedResult && (

          <div>

            {/* 1. 大纲层级选择 */}

            {type === 'outline' && (

              <div>

                <div style={{ fontWeight: 600, marginBottom: '8px', color: '#1e293b' }}>

                  选择大纲详细层级：

                </div>

                <Radio.Group

                  value={outlineLevel}

                  onChange={(e) => setOutlineLevel(e.target.value)}

                  style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}

                >

                  <Radio value={1}>

                    <div>

                      <Text strong>1级大纲 (简明架构)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        只列出顶层核心大纲模块，适合简短备忘、会议快速纪要。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value={2}>

                    <div>

                      <Text strong style={{ color: '#2563eb' }}>2级大纲 (标准结构 · 推荐)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        包含主要章节与核心小节，层次适中，适合大多数技术与业务文档。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value={3}>

                    <div>

                      <Text strong>3级大纲 (详细深度拆解)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        深入拆解至三级子要点，适合长篇指南、体系化方案与深度专栏。

                      </Paragraph>

                    </div>

                  </Radio>

                </Radio.Group>

              </div>

            )}



            {/* 2. 扩展类型选择 */}

            {type === 'expand' && (

              <div>

                <div style={{ fontWeight: 600, marginBottom: '8px', color: '#1e293b' }}>

                  选择内容扩展侧重点：

                </div>

                <Radio.Group

                  value={expansionType}

                  onChange={(e) => setExpansionType(e.target.value)}

                  style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}

                >

                  <Radio value="detail">

                    <div>

                      <Text strong style={{ color: '#10b981' }}>详细阐述 (detail · 推荐)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        详细阐述现有每个要点，扩充上下文背景，补充更多技术细节和说明。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="example">

                    <div>

                      <Text strong>添加具体示例 (example)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        为文档中的抽象概念与关键逻辑补充具象化用例。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="theory">

                    <div>

                      <Text strong>理论与文献依据 (theory)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        增加相关的理论依据、设计模式与专业文献支撑。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="practice">

                    <div>

                      <Text strong>落地实践与场景 (practice)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        补充工程实践经验、踩坑指南与生产环境落地应用场景。

                      </Paragraph>

                    </div>

                  </Radio>

                </Radio.Group>

              </div>

            )}



            {/* 3. 优化目标选择 */}

            {type === 'optimize' && (

              <div>

                <div style={{ fontWeight: 600, marginBottom: '8px', color: '#1e293b' }}>

                  选择优化目标：

                </div>

                <Radio.Group

                  value={optimizationTarget}

                  onChange={(e) => setOptimizationTarget(e.target.value)}

                  style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}

                >

                  <Radio value="readability">

                    <div>

                      <Text strong style={{ color: '#f59e0b' }}>通俗易读 (readability · 推荐)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        提高文档可读性，消除晦涩表达，优化句式结构并适当精炼分段。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="professional">

                    <div>

                      <Text strong>专业严谨 (professional)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        使用严谨专业术语与正式技术风格，提高文档的权威性与格式规范。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="seo">

                    <div>

                      <Text strong>检索与SEO友好 (seo)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        优化关键词密度与排布，增强标题层级与文档主题的相关性。

                      </Paragraph>

                    </div>

                  </Radio>

                </Radio.Group>

              </div>

            )}



            {/* 4. 添加示例选择 */}

            {type === 'example' && (

              <div>

                <div style={{ fontWeight: 600, marginBottom: '8px', color: '#1e293b' }}>

                  选择要添加的示例类型：

                </div>

                <Radio.Group

                  value={exampleType}

                  onChange={(e) => setExampleType(e.target.value)}

                  style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}

                >

                  <Radio value="code">

                    <div>

                      <Text strong style={{ color: '#8b5cf6' }}>代码示例 (code · 推荐)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        添加规范整洁的代码块，包含清晰的方法签名与详细行内注释。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="case">

                    <div>

                      <Text strong>业务真实案例 (case)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        补充有代表性的业务落地案例、问题排查现场与详细解决说明。

                      </Paragraph>

                    </div>

                  </Radio>

                  <Radio value="data">

                    <div>

                      <Text strong>数据与对比指标 (data)</Text>

                      <Paragraph type="secondary" style={{ margin: 0, fontSize: '12px' }}>

                        增加真实可信的数据表格、基准测试性能对比与来源指标。

                      </Paragraph>

                    </div>

                  </Radio>

                </Radio.Group>

              </div>

            )}

          </div>

        )}

      </div>

    </Modal>

  );

};

export default AIDocumentAssistantModal;

