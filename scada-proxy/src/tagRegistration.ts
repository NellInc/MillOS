import type { TagDefinition, TagRegistry } from './TagRegistry';
import type { ModbusAdapter } from './adapters/ModbusAdapter';
import type { OPCUAAdapter } from './adapters/OPCUAAdapter';

export interface ModbusRegistrationConfig {
  tagId: string;
  slaveId: number;
  registerType: 'holding' | 'input' | 'coil' | 'discrete';
  address: number;
  count: number;
  dataType: 'FLOAT32' | 'INT16' | 'INT32' | 'BOOL';
}

export function modbusRegisterCount(dataType: TagDefinition['dataType']): number {
  switch (dataType) {
    case 'FLOAT32':
    case 'INT32':
      return 2;
    case 'INT16':
    case 'BOOL':
    default:
      return 1;
  }
}

export function deriveModbusConfig(tag: TagDefinition): ModbusRegistrationConfig | null {
  if (tag.protocol !== 'modbus') return null;

  let registerType: ModbusRegistrationConfig['registerType'] = tag.modbusRegister ?? 'holding';
  let address = tag.modbusOffset;

  if (address === undefined) {
    const num = parseInt(tag.address, 10);
    if (!Number.isFinite(num)) return null;
    if (num >= 40001 && num <= 49999) {
      registerType = 'holding';
      address = num - 40001;
    } else if (num >= 30001 && num <= 39999) {
      registerType = 'input';
      address = num - 30001;
    } else if (num >= 10001 && num <= 19999) {
      registerType = 'discrete';
      address = num - 10001;
    } else if (num >= 1 && num <= 9999) {
      registerType = 'coil';
      address = num - 1;
    } else if (num >= 0) {
      address = num;
    } else {
      return null;
    }
  }

  const dataType: ModbusRegistrationConfig['dataType'] =
    tag.dataType === 'STRING' ? 'INT16' : tag.dataType;

  return {
    tagId: tag.id,
    slaveId: tag.modbusSlave ?? 1,
    registerType,
    address,
    count: modbusRegisterCount(tag.dataType),
    dataType,
  };
}

export function registerAdapterTags(
  tagRegistry: TagRegistry,
  opcuaAdapter: Pick<OPCUAAdapter, 'registerTag'> | null,
  modbusAdapter: Pick<ModbusAdapter, 'registerTag'> | null
): { opcuaCount: number; modbusCount: number } {
  let opcuaCount = 0;
  let modbusCount = 0;

  if (opcuaAdapter) {
    for (const tag of tagRegistry.getTagsByProtocol('opcua')) {
      if (tag.address) {
        opcuaAdapter.registerTag(tag.id, tag.address);
        opcuaCount += 1;
      }
    }
  }

  if (modbusAdapter) {
    for (const tag of tagRegistry.getTagsByProtocol('modbus')) {
      const cfg = deriveModbusConfig(tag);
      if (cfg) {
        modbusAdapter.registerTag(cfg);
        modbusCount += 1;
      }
    }
  }

  return { opcuaCount, modbusCount };
}

export function parseAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const defaults = ['http://localhost:3000', 'http://localhost:5173'];
  const raw = [env.ALLOWED_ORIGINS, env.CORS_ORIGIN].filter(Boolean).join(',');
  const configured = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return Array.from(new Set([...defaults, ...configured]));
}
