import type { K8sServicePort, K8sServiceRow } from '../api';

interface PortDraft {
  id?: string;
  name: string;
  port: number;
  targetPort: string;
  nodePort?: number;
  protocol: string;
}

export interface ServiceDraft {
  name: string;
  namespace: string;
  type: string;
  selector: string;
  ports: PortDraft[];
}

let portDraftIdSeq = 0;

function nextPortDraftId(): string {
  portDraftIdSeq += 1;
  return `svc-port-${portDraftIdSeq}`;
}

export const emptyServicePort = (): PortDraft => ({
  id: nextPortDraftId(),
  name: '',
  port: 80,
  targetPort: '8080',
  protocol: 'TCP',
});

export function createServiceDraft(row?: K8sServiceRow): ServiceDraft {
  return row
    ? {
        name: row.name,
        namespace: row.namespace,
        type: row.type,
        selector: Object.entries(row.selector ?? {})
          .map(([key, value]) => `${key}=${value}`)
          .join(', '),
        ports: row.ports.map((port) => ({
          ...port,
          id: nextPortDraftId(),
          name: port.name ?? '',
          targetPort: String(port.targetPort),
        })),
      }
    : {
        name: '',
        namespace: 'default',
        type: 'ClusterIP',
        selector: '',
        ports: [emptyServicePort()],
      };
}

function isValidPortNumber(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= 65535;
}

function isValidTargetPortName(value: string): boolean {
  return value.length <= 15 && /^[a-z0-9](?:[-a-z0-9]*[a-z0-9])?$/.test(value) && /[a-z]/.test(value);
}

function isValidServicePortName(value: string): boolean {
  return value.length <= 63 && /^[a-z0-9](?:[-a-z0-9]*[a-z0-9])?$/.test(value);
}

function resolveTargetPort(target: string, fallbackPort: number): number | string {
  if (!target) return fallbackPort;
  if (/^\d+$/.test(target)) return Number(target);
  return target;
}

function isValidTargetPort(targetPort: number | string): boolean {
  return typeof targetPort === 'number'
    ? isValidPortNumber(targetPort)
    : isValidTargetPortName(targetPort);
}

function isValidOptionalNodePort(nodePort?: number): boolean {
  if (nodePort === undefined || nodePort === 0) return true;
  return isValidPortNumber(nodePort);
}

function isValidPortEntryName(name: string, totalPorts: number, seenNames: Set<string>): boolean {
  if (!name) return totalPorts <= 1;
  return isValidServicePortName(name) && !seenNames.has(name);
}

function parseDraftSelector(rawSelector: string): Record<string, string> | null {
  const selector: Record<string, string> = {};
  if (!rawSelector.trim()) return selector;
  for (const entry of rawSelector.split(',')) {
    const parts = entry.trim().split('=');
    const key = parts[0].trim();
    if (parts.length !== 2 || !key || Object.hasOwn(selector, key)) {
      return null;
    }
    // Define own keys so a literal __proto__ label cannot disappear during parsing.
    Object.defineProperty(selector, key, { value: parts[1].trim(), enumerable: true });
  }
  return selector;
}

function buildK8sServicePort(
  port: PortDraft,
  name: string,
  targetPort: number | string,
  serviceType: string,
): K8sServicePort {
  return {
    name: name || undefined,
    port: port.port,
    targetPort,
    nodePort: serviceType === 'ClusterIP' ? undefined : port.nodePort,
    protocol: port.protocol,
  };
}

function parseDraftPorts(draft: ServiceDraft): K8sServicePort[] | null {
  if (!draft.ports.length) return null;
  const names = new Set<string>();
  const ports: K8sServicePort[] = [];
  for (const port of draft.ports) {
    const name = port.name.trim();
    const targetPort = resolveTargetPort(port.targetPort.trim(), port.port);
    const valid =
      isValidPortNumber(port.port) &&
      isValidTargetPort(targetPort) &&
      isValidOptionalNodePort(port.nodePort) &&
      isValidPortEntryName(name, draft.ports.length, names);
    if (!valid) return null;
    if (name) names.add(name);
    ports.push(buildK8sServicePort(port, name, targetPort, draft.type));
  }
  return ports;
}

export function serviceDraftPayload(draft: ServiceDraft):
  | {
      selector: Record<string, string>;
      ports: K8sServicePort[];
    }
  | string {
  if (!draft.name.trim() || !draft.namespace.trim()) return 'business.k8s.service.requiredFields';
  const selector = parseDraftSelector(draft.selector);
  if (!selector) return 'business.k8s.service.selectorInvalid';
  const ports = parseDraftPorts(draft);
  if (!ports) return 'business.k8s.service.portsInvalid';
  return { selector, ports };
}
