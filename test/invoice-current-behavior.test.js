'use strict';

var assert = require('node:assert/strict');
var test = require('node:test');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function checkoutOrder(item, coupon) {
  var items = [item];
  var totals = pricing.computeTotals(items, coupon || '');

  return {
    id: 1234,
    date: '01/02/2026',
    customer: 'In-memory customer',
    status: 'completed',
    paymentMode: 'cash',
    coupon: coupon || '',
    items: items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice matches checkout HSN GST when the order line has no gstRate', function () {
  var order = checkoutOrder({
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  });

  var billed = { subtotal: order.subtotal, tax: order.tax, total: order.total };
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(billed, { subtotal: 200, tax: 10, total: 210 });
  assert.deepEqual({
    subtotal: invoiceFigures.subtotal,
    tax: invoiceFigures.tax,
    total: invoiceFigures.total,
    lineGstPercent: invoiceFigures.rows[0].gstPercent
  }, { subtotal: 200, tax: 10, total: 210, lineGstPercent: 5 });
});

test('CURRENT BEHAVIOUR: invoice uses gstRate when it is present on a line', function () {
  var order = checkoutOrder({
    id: 2,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    gstRate: 5,
    price: 100,
    qty: 2
  });

  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepEqual({ tax: invoiceFigures.tax, total: invoiceFigures.total }, { tax: 10, total: 210 });
});

test('invoice uses the same capped coupon discount and GST calculation as checkout', function () {
  var order = checkoutOrder({
    id: 3,
    sku: 'TEA-1',
    name: 'Wholesale tea',
    hsn: '0902',
    price: 4000,
    qty: 1
  }, 'WHOLESALE15');

  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepEqual({
    billedDiscount: order.discount,
    billedTax: order.tax,
    billedTotal: order.total
  }, { billedDiscount: 400, billedTax: 648, billedTotal: 4248 });
  assert.deepEqual({
    invoiceDiscount: invoiceFigures.discount,
    invoiceTax: invoiceFigures.tax,
    invoiceTotal: invoiceFigures.total
  }, { invoiceDiscount: 400, invoiceTax: 648, invoiceTotal: 4248 });
});

test('GST reconciliation reports a match when invoice and checkout figures agree', function () {
  var order = checkoutOrder({
    id: 4,
    sku: 'TEA-1',
    name: 'Tea',
    hsn: '0902',
    price: 1000,
    qty: 1
  }, 'SAVE10');
  var result = reports.getGstReconciliation({
    orders: [order],
    products: [],
    customers: []
  });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual({
    delta: result.rows[0].delta,
    matched: result.rows[0].matched,
    ledgerTax: result.rows[0].ledgerTax,
    invoiceTax: result.rows[0].invoiceTax
  }, { delta: 0, matched: true, ledgerTax: 162, invoiceTax: 162 });
});

