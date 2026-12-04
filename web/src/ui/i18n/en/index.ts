import { EN_DELIVERY } from './delivery.ts';
import { EN_COLLABORATION } from './collaboration.ts';
// en 词条聚合：把各分片合为一张总表供 i18n.t 查询。新增分片在此登记一次即可。
import { EN_CONSOLE } from './console.ts';
import { EN_DECISION } from './decision.ts';
import { EN_COMPOSER } from './composer.ts';
import { EN_FILES } from './files.ts';
import { EN_MISC } from './misc.ts';
import { EN_MODELS_MISC } from './models_misc.ts';
import { EN_SESSIONS } from './sessions.ts';
import { EN_SETTINGS } from './settings.ts';
import { EN_SHELL } from './shell.ts';
import { EN_STREAM } from './stream.ts';
import { EN_TABS_AUDIT_CHANGES } from './tabsAuditChanges.ts';
import { EN_TABS_TOOLS_VAULT } from './tabsToolsVault.ts';
import { EN_TABS_CONTROL } from './tabsControl.ts';

/** en 词条总表。键 = 中文原文；缺词条时 t() 回落中文原文（完整性由 i18nCoverage 测试兜底）。 */
export const EN: Record<string, string> = {
  ...EN_DELIVERY,
  ...EN_COLLABORATION,
  ...EN_CONSOLE,
  ...EN_DECISION,
  ...EN_COMPOSER,
  ...EN_FILES,
  ...EN_MISC,
  ...EN_MODELS_MISC,
  ...EN_SESSIONS,
  ...EN_SETTINGS,
  ...EN_SHELL,
  ...EN_STREAM,
  ...EN_TABS_AUDIT_CHANGES,
  ...EN_TABS_TOOLS_VAULT,
  ...EN_TABS_CONTROL,
};
