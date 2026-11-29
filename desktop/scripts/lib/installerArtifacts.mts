/**
 * 安装包产物定位与摘要清单（发布侧单一真源，2026-11-29）。
 *
 * `npm run installer` 与 `packArtifacts`（pack/dist/dist:ci）都要做同一件事：在 `release/` 里
 * 找到**本次**产出的安装包，写一份 `.sha256` 旁车清单，供下载页/用户核对。第二份实现一旦出现，
 * 两边就会漂移（文件名带版本、`__uninstaller.exe` 是中间产物这类细节最容易各写各的），
 * 所以收在这里。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/** 校验清单里记录的摘要（`<sha256>  <文件名>`，与 `sha256sum` 同格式）。 */
export interface SidecarDigest {
  /** 安装包绝对路径。 */
  readonly setup: string;
  /** 小写十六进制 SHA-256。 */
  readonly sha256: string;
  /** 旁车清单绝对路径。 */
  readonly sidecar: string;
}

/** 桌面端 `release/` 里的 NSIS 中间产物标记（卸载器/提权器不是发布物）。 */
const NON_PRODUCT_MARKERS: readonly string[] = Object.freeze(['__uninstaller', 'elevate']);

/**
 * 安装包产物工具（纯静态类：无实例状态）。
 */
export class InstallerArtifacts {
  private constructor() {}

  /**
   * 在 `release/` 里找最新的安装包（按修改时间倒序，排除 NSIS 中间产物）。
   * @param releaseDir `release` 目录绝对路径。
   * @returns 安装包绝对路径；没有则 null。
   */
  public static newestInstaller(releaseDir: string): string | null {
    if (!existsSync(releaseDir)) return null;
    const candidates = readdirSync(releaseDir)
      .filter((name) => name.toLowerCase().endsWith('.exe'))
      .filter((name) => !NON_PRODUCT_MARKERS.some((marker) => name.toLowerCase().includes(marker)))
      .map((name) => join(releaseDir, name))
      .filter((path) => statSync(path).isFile())
      .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
    return candidates[0] ?? null;
  }

  /**
   * 计算安装包 SHA-256 并写旁车清单。
   * @param setup 安装包绝对路径。
   * @returns 摘要与清单路径。
   */
  public static writeSidecar(setup: string): SidecarDigest {
    const sha256 = createHash('sha256').update(readFileSync(setup)).digest('hex');
    const sidecar = `${setup}.sha256`;
    writeFileSync(sidecar, `${sha256}  ${basename(setup)}\n`, 'utf8');
    return Object.freeze({ setup, sha256, sidecar });
  }
}
