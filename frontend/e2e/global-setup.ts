import { execFileSync } from 'node:child_process';

export default function globalSetup(): void {
  execFileSync(process.execPath, [`${__dirname}/patch-zen.mjs`], { stdio: 'inherit' });
}
