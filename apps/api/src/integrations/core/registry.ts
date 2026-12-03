import type {
  AiProviderConnector,
  BankSyncConnector,
  Connector,
  ReceiptSourceConnector,
} from './types.js';

export class ConnectorRegistry {
  private readonly connectors = new Map<string, Connector>();

  register(connector: Connector): void {
    this.connectors.set(connector.id, connector);
  }

  get(id: string): Connector | undefined {
    return this.connectors.get(id);
  }

  getBankSyncConnector(id: string): BankSyncConnector {
    const connector = this.connectors.get(id);
    if (!connector || connector.kind !== 'bank_sync') {
      throw new Error(`Bank sync connector "${id}" is not registered`);
    }
    return connector as BankSyncConnector;
  }

  getReceiptSourceConnector(id: string): ReceiptSourceConnector {
    const connector = this.connectors.get(id);
    if (!connector || connector.kind !== 'receipt_source') {
      throw new Error(`Receipt source connector "${id}" is not registered`);
    }
    return connector as ReceiptSourceConnector;
  }

  getAiProviderConnector(id: string): AiProviderConnector {
    const connector = this.connectors.get(id);
    if (!connector || connector.kind !== 'ai_provider') {
      throw new Error(`AI provider connector "${id}" is not registered`);
    }
    return connector as AiProviderConnector;
  }

  list(): Connector[] {
    return Array.from(this.connectors.values());
  }
}

export const connectorRegistry = new ConnectorRegistry();
