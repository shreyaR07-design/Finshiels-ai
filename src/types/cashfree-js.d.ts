declare module '@cashfreepayments/cashfree-js' {
  export interface CashfreeLoadOptions {
    mode: 'sandbox' | 'production';
  }

  export interface CashfreeCheckoutOptions {
    paymentSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_modal' | '_top' | HTMLElement;
    returnUrl?: string;
  }

  export interface CashfreeCheckoutResult {
    error?: {
      message?: string;
      code?: string;
      status?: string;
    };
    redirect?: boolean;
    paymentDetails?: {
      paymentMessage?: string;
      orderId?: string;
    };
  }

  export interface CashfreeInstance {
    checkout: (options: CashfreeCheckoutOptions) => Promise<CashfreeCheckoutResult>;
  }

  export function load(options: CashfreeLoadOptions): Promise<CashfreeInstance | null>;
}

interface Window {
  Cashfree?: (options: { mode: 'sandbox' | 'production' }) => {
    checkout: (options: {
      paymentSessionId: string;
      redirectTarget?: '_self' | '_blank' | '_modal' | '_top' | HTMLElement;
      returnUrl?: string;
    }) => Promise<{
      error?: { message?: string; code?: string; status?: string };
      redirect?: boolean;
      paymentDetails?: { paymentMessage?: string; orderId?: string };
    }>;
  };
}
