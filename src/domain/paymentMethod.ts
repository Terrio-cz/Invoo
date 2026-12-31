/** Whether the payment method written on an invoice is a bank transfer, the only one a QR payment belongs to. */
export function isBankTransfer(paymentMethod: string): boolean {
  return paymentMethod.toLowerCase().includes('převod');
}
