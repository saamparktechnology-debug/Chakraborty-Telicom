export const CUSTOMER_ENDPOINTS = {
  DASHBOARD: (customerId: string) => `/customers/${customerId}/dashboard`,
  TOGGLE_SKIP_DAY: "/customers/skip-days/toggle",
  TOGGLE_SKIP: "/customers/skip-days/toggle",
  ONE_TIME_ORDERS: "/customers/one-time-orders",
  CANCEL_ONE_TIME_ORDER: (orderId: string) =>
    `/customers/one-time-orders/${orderId}`,
} as const;
