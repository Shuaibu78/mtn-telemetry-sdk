import type { NetworkAdapter } from './queue';

type NetInfoState = {
  isConnected: boolean | null;
};

type NetInfoModule = {
  fetch(): Promise<NetInfoState>;
  addEventListener(listener: (state: NetInfoState) => void): () => void;
};

let netInfoModule: NetInfoModule | null = null;

try {
  netInfoModule = require('@react-native-community/netinfo') as NetInfoModule;
} catch {
}

export class ReactNativeNetworkAdapter implements NetworkAdapter {
  private currentState: boolean = true; // Assume online by default

  constructor() {
    if (netInfoModule) {
      netInfoModule.fetch().then((state) => {
        this.currentState = state.isConnected ?? true;
      }).catch(() => {
        this.currentState = true;
      });
    }
  }

  isOnline(): boolean {
    return this.currentState;
  }

  addListener(listener: (online: boolean) => void): () => void {
    if (!netInfoModule) {
      return () => {};
    }

    const unsubscribe = netInfoModule.addEventListener((state) => {
      const online = state.isConnected ?? true;
      this.currentState = online;
      listener(online);
    });

    return unsubscribe;
  }
}

export class AlwaysOnlineNetworkAdapter implements NetworkAdapter {
  isOnline(): boolean {
    return true;
  }

  addListener(): () => void {
    return () => {};
  }
}
