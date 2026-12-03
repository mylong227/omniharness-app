import * as React from 'react';
import Alert from 'antd/es/alert';
import Button from 'antd/es/button';
import Card from 'antd/es/card';
import Collapse from 'antd/es/collapse';
import Input from 'antd/es/input';
import Select from 'antd/es/select';
import Space from 'antd/es/space';
import Tag from 'antd/es/tag';
import Typography from 'antd/es/typography';
import Popconfirm from 'antd/es/popconfirm';
import { useApp } from '../../context.ts';
import { t } from '../../i18n/i18n.ts';
import { TaskCenterController } from './TaskCenterController.ts';
import { DeliveryPlanEditor } from './DeliveryPlanEditor.tsx';
import { DeliveryEvidenceList } from './DeliveryEvidenceList.tsx';
import { DeliveryFindings } from './DeliveryFindings.tsx';
import { DeliveryLabels } from './DeliveryLabels.ts';
import { DeliveryConversation } from './DeliveryConversation.tsx';
import './delivery.css';

export function DeliveryTab(): React.ReactElement {
  const { api, workspaceEpoch } = useApp();
  const controller = React.useMemo(() => new TaskCenterController(api.delivery), [api, workspaceEpoch]);
  const state = React.useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  React.useEffect(() => controller.mount(), [controller]);
  const order = state.order;
  const busy = state.operation !== null;
  const running = order?.status === 'running' || order?.status === 'paused';
  return <section className="delivery-center" aria-label={t('任务交付中心')}>
    <div className="delivery-toolbar"><Typography.Title level={4} style={{ margin: 0 }}>{t('任务交付中心')}</Typography.Title><Button onClick={() => void controller.refresh()} loading={state.loading}>{t('刷新')}</Button></div>
    <Typography.Paragraph type="secondary">{t('规划工作，在独立工作区执行，用验证和评审结果验收交付。')}</Typography.Paragraph>
    {state.error && <Alert type="error" showIcon message={state.error} />}
    {state.operation && <Alert type="info" showIcon message={t(state.operation) + '…'} action={<Button onClick={() => void controller.stop()}>{t('停止当前执行')}</Button>} />}
    <Collapse items={[{ key: 'create', label: t('新建交付单'), children: <Space direction="vertical" style={{ width: '100%' }}>
      <Input.TextArea aria-label={t('交付目标')} placeholder={t('例如：增加 CSV 导出，补齐测试和使用说明')} rows={3} value={state.goal} onChange={(event) => controller.draft({ goal: event.target.value })} />
      <Input.TextArea aria-label={t('验收要求')} placeholder={t('验收要求，每行一项；留空时以目标为准')} rows={2} value={state.acceptance} onChange={(event) => controller.draft({ acceptance: event.target.value })} />
      <Input.TextArea aria-label={t('验证命令')} placeholder={t('填写本项目实际使用的验证命令，每行一条')} rows={3} value={state.commands} onChange={(event) => controller.draft({ commands: event.target.value })} />
      <Space wrap><span>{t('任务并发')}</span><Select aria-label={t('任务并发')} value={state.concurrency} options={[1, 2, 3].map((value) => ({ value, label: String(value) }))} onChange={(concurrency: number) => controller.draft({ concurrency })} />
        <Button type="primary" disabled={busy || state.snapshot === null} onClick={() => void controller.create()}>{t('创建交付单')}</Button></Space>
      <Typography.Text type="secondary">{t('从当前已提交版本开始；原项目未提交的改动保留。验证命令由你配置，AI 计划不能修改这些命令。')}</Typography.Text>
    </Space> }]} defaultActiveKey={['create']} />
    <div className="delivery-layout">
      <nav aria-label={t('交付单列表')} className="delivery-orders">
        {state.snapshot?.orders.map((item) => <Button key={item.id} block type={item.id === order?.id ? 'primary' : 'default'} onClick={() => void controller.select(item.id)} className="delivery-order-button">{item.title}<small>{t(DeliveryLabels.of(item.status))}</small></Button>)}
        {state.snapshot?.orders.length === 0 && <Typography.Text type="secondary">{t('创建第一张交付单开始')}</Typography.Text>}
      </nav>
      {order && <div className="delivery-detail">
        <Space wrap><Typography.Title level={5} style={{ margin: 0 }}>{order.title}</Typography.Title><Tag>{t(DeliveryLabels.of(order.status))}</Tag><span>{t('计划版本')} {order.planVersion}</span></Space>
        <Typography.Paragraph>{order.goal}</Typography.Paragraph>
        <div className="delivery-meta">{order.repo}<br />{t('基准版本')}：{order.base}</div>
        {order.error && <Alert type="warning" message={order.error} />}
        <Space wrap className="delivery-actions">
          <Button disabled={busy || running || order.status === 'accepted' || order.status === 'archived'} onClick={() => void controller.propose()}>{t('AI 拆分计划')}</Button>
          <Button disabled={busy || running || !state.planDirty} onClick={() => void controller.savePlan()}>{t('保存计划')}</Button>
          <Button type="primary" disabled={busy || state.planDirty || order.tasks.length === 0 || order.status === 'accepted' || order.status === 'archived'} onClick={() => void controller.start()}>{order.status === 'paused' ? t('继续调度') : t('确认计划并开始')}</Button>
          <Button disabled={busy || order.status !== 'running'} onClick={() => void controller.pause()}>{t('暂停调度')}</Button>
          <Button danger disabled={!running && !busy} onClick={() => void controller.stop()}>{t('停止当前执行')}</Button>
          <Button disabled={busy || running || !order.tasks.every((task) => task.status === 'ready' || task.status === 'integrated') || order.tasks.length === 0} onClick={() => void controller.integrate()}>{t('集成并验证')}</Button>
          <Button disabled={busy} onClick={() => void controller.report()}>{t('导出记录')}</Button>
        </Space>
        <Collapse items={[{ key: 'plan', label: t('任务计划与依赖'), children: <DeliveryPlanEditor controller={controller} disabled={busy || running || order.status === 'accepted' || order.status === 'archived'} /> },
          { key: 'checks', label: t('已授权的验证命令'), children: <pre className="delivery-output">{order.checks.map((check) => check.command).join('\n')}</pre> }]} />
        <div className="delivery-board">
          {order.tasks.map((task) => {
            const attempt = task.attempts.at(-1);
            return <Card key={task.id} size="small" title={task.title} extra={<Tag>{t(DeliveryLabels.of(task.status))}</Tag>}>
              <Space direction="vertical" style={{ width: '100%' }}>
                <Typography.Text type="secondary">{attempt ? t(DeliveryLabels.of(attempt.phase)) : (task.dependsOn.length > 0 ? t('等待前置任务') : t('等待启动'))}</Typography.Text>
                {task.reason && <Alert type="warning" message={task.reason} />}
                <Typography.Paragraph>{task.prompt}</Typography.Paragraph>
                {task.dependsOn.length > 0 && <span>{t('前置任务')}：{task.dependsOn.map((id) => order.tasks.find((row) => row.id === id)?.title ?? id).join('、')}</span>}
                <ul>{task.acceptance.map((criterion, index) => <li key={index}>{criterion}</li>)}</ul>
                <Space wrap>
                  <Button disabled={busy || task.workspace === undefined} onClick={() => void controller.inspect(task.id)}>{t('查看改动')}</Button>
                  <Button danger disabled={busy || !['pending', 'queued', 'running', 'blocked'].includes(task.status)} onClick={() => void controller.cancel(task.id)}>{t('取消任务')}</Button>
                </Space>
                <div className="delivery-meta">{task.workspace}</div>
                {attempt && <><span>{t('执行次数')}：{task.attempts.length} · {attempt.model}</span><Typography.Paragraph>{attempt.summary}</Typography.Paragraph>
                  <DeliveryEvidenceList repo={order.repo} orderId={order.id} evidence={attempt.evidence} />
                  {attempt.findings.map((finding) => <DeliveryFindings key={finding.id} finding={finding} taskId={task.id} controller={controller} disabled={busy || running} />)}
                  {attempt.error && <Alert type="error" message={attempt.error} />}
                  <Collapse items={[{ key: 'conversation', label: t('对话与工具轨迹'), children: <DeliveryConversation repo={order.repo} orderId={order.id} taskId={task.id} attemptId={attempt.id} running={task.status === 'running'} /> }, { key: 'attempts', label: t('执行记录'), children: <pre className="delivery-output">{JSON.stringify(task.attempts.map(({ evidence, ...row }) => ({ ...row, evidence: evidence.map(({ output, ...item }) => item) })), null, 2)}</pre> }]} />
                </>}
              </Space>
            </Card>;
          })}
        </div>
        {order.candidate && <Card title={t('交付候选')}>
          <Space direction="vertical" style={{ width: '100%' }}>
            <div className="delivery-meta">{order.candidate.branch}<br />{order.candidate.commit}<br />{order.candidate.workspace}</div>
            <DeliveryEvidenceList repo={order.repo} orderId={order.id} evidence={order.candidate.evidence} />
            {order.candidate.findings.map((finding) => <DeliveryFindings key={finding.id} finding={finding} taskId="candidate" controller={controller} disabled={busy || running} />)}
            <Space wrap><Button disabled={busy} onClick={() => void controller.inspect('candidate')}>{t('查看集成改动')}</Button>
              <Button type="primary" disabled={busy || order.status !== 'awaiting_acceptance'} onClick={() => void controller.accept()}>{t('验收此版本')}</Button></Space>
          </Space>
        </Card>}
        <Space wrap>
          <Button disabled={busy || running} onClick={() => void controller.archive(false)}>{t('归档并保留工作区')}</Button>
          <Popconfirm title={t('清理本交付单的工作区？执行记录仍会保留。')} onConfirm={() => controller.archive(true)}>
            <Button danger disabled={busy || running}>{t('归档并清理工作区')}</Button>
          </Popconfirm>
        </Space>
      </div>}
    </div>
    {state.inspection && <Card title={t('改动预览')}><div className="delivery-meta">{state.inspection.workspace} · {state.inspection.revision}</div><pre className="delivery-output">{state.inspection.patch || t('没有代码改动')}</pre></Card>}
    {state.report && <Card title={t('交付记录')}><Typography.Text copyable={{ text: state.report }}>{t('复制已脱敏的交付记录')}</Typography.Text><pre className="delivery-output">{state.report}</pre></Card>}
  </section>;
}
