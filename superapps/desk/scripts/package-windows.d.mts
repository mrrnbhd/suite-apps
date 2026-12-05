export interface WindowsIdentity {
  readonly appId: string;
  readonly productName: string;
  readonly shortcutName: string;
  readonly artifactName: string;
}

export interface WindowsBuildMetadata {
  readonly revision?: string;
  readonly builtAt?: string;
}

export function windowsIdentity(channel: string, version: string): WindowsIdentity;

export function windowsBuildArgs(
  channel: string,
  version: string,
  options?: WindowsBuildMetadata,
): string[];

export function revisionFrom(
  revision: string | undefined,
  env?: Readonly<Record<string, string | undefined>>,
): string | undefined;
