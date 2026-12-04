export interface WindowsIdentity {
  readonly appId: string;
  readonly productName: string;
  readonly shortcutName: string;
  readonly artifactName: string;
}

export function windowsIdentity(channel: string, version: string): WindowsIdentity;

export function windowsBuildArgs(channel: string, version: string): string[];
