import { t } from '../../i18n/i18n.ts';
import { DeliveryLog } from './DeliveryLog.tsx';
import { DeliveryLabels } from './DeliveryLabels.ts';
import * as React from 'react';
import Collapse from 'antd/es/collapse';
import Tag from 'antd/es/tag';
import Space from 'antd/es/space';
import type { DeliveryEvidence } from '../../../../../src/types/delivery/DeliveryEvidence.ts';

interface Props { readonly repo: string; readonly orderId: string; readonly evidence: readonly DeliveryEvidence[]; }
export function DeliveryEvidenceList({ evidence, repo, orderId }: Props): React.ReactElement {
  return <Collapse size="small" items={evidence.map((item) => ({
    key: item.id,
    label: <Space wrap><Tag color={item.status === 'passed' ? 'success' : 'warning'}>{t(DeliveryLabels.of(item.status))}</Tag><span>{item.command}</span><span>exit={item.exitCode ?? '—'}</span></Space>,
    children: <><div className="delivery-meta">{item.cwd}<br />{item.executable} · {item.node}<br />{item.startedAt} → {item.endedAt}<br />{item.revision}</div><pre className="delivery-output">{item.output}</pre>{item.outputTruncated && <Collapse items={[{ key: item.id, label: t('查看完整日志'), children: <DeliveryLog repo={repo} orderId={orderId} evidenceId={item.id} /> }]} />}</>,
  }))} />;
}
