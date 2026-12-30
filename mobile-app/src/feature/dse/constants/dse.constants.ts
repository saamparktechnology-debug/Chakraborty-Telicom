export const DSE_ENDPOINTS = {
  RETAILERS: "/users/retailers",
  CUSTOMERS: "/users/customers",
  PRODUCTS: "/products",
  ORDERS: "/retailer-orders",
  CREATE_INDENT: "/retailer-orders/indent",
  INSTANT_BILL: (orderId: string) => `/retailer-orders/${orderId}/instant-bill`,
  UPDATE_INVOICE: (orderId: string) => `/retailer-orders/${orderId}`,
  SPOT_BILL: "/retailer-orders/spot-bill",
  UNREGISTERED_BILL: "/retailer-orders/unregistered-bill",
  COLLECT_DUE: "/retailer-orders/collect-due",
  CONFIRM_CUSTOMER_DELIVERY: "/customers/deliveries/confirm",
  ONE_TIME_ORDERS: "/customers/one-time-orders",
  DELIVER_ONE_TIME_ORDER: (orderId: string) =>
    `/customers/one-time-orders/${orderId}/deliver`,
  ONBOARD_USER: "/users/onboard",
  STOCK_OVERVIEW: "/stock/overview",
  EOD_CASH: "/stock/eod-cash",
} as const;
