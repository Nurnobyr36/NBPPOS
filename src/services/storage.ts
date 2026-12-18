import { Product, Customer, Supplier, Sale, Purchase, ShopSettings, StockMovement } from '../types';
import {
  initialProducts,
  initialCustomers,
  initialSuppliers,
  initialSales,
  initialPurchases,
  initialShopSettings,
  initialStockMovements,
} from '../data/mockData';
import {
  syncProductToFirestore,
  deleteProductFromFirestore,
  syncPurchaseToFirestore,
  syncCustomerToFirestore,
  syncSupplierToFirestore,
  syncStockMovementToFirestore,
  syncShopSettingsToFirestore,
  syncSaleAndStockBatchToFirestore,
  syncStockAdjustmentBatchToFirestore,
  syncPurchaseAndStockBatchToFirestore,
  collectCustomerDueTransaction,
  paySupplierDueTransaction,
  deleteSaleAndRestoreTransaction,
  updateSaleDeltaTransaction,
} from './firebase';
import { broadcastSync } from './realtimeSync';

const STORAGE_KEYS = {
  PRODUCTS: 'ssp_products_v1',
  CUSTOMERS: 'ssp_customers_v1',
  SUPPLIERS: 'ssp_suppliers_v1',
  SALES: 'ssp_sales_v1',
  PURCHASES: 'ssp_purchases_v1',
  SETTINGS: 'ssp_settings_v1',
  STOCK_MOVEMENTS: 'ssp_movements_v1',
  LANG: 'ssp_lang_v1',
  THEME: 'ssp_theme_v1',
};

const DELETED_KEYS_PREFIX = 'ssp_deleted_ids_';

export function markDeletedId(collectionName: string, id: string): void {
  try {
    const key = DELETED_KEYS_PREFIX + collectionName;
    const raw = localStorage.getItem(key);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(id)) {
      list.push(id);
      if (list.length > 300) list.shift();
      localStorage.setItem(key, JSON.stringify(list));
    }
  } catch (e) {
    console.warn('markDeletedId error:', e);
  }
}

export function unmarkDeletedId(collectionName: string, id: string): void {
  try {
    const key = DELETED_KEYS_PREFIX + collectionName;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const list: string[] = JSON.parse(raw);
    const filtered = list.filter((item) => item !== id);
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch (e) {
    console.warn('unmarkDeletedId error:', e);
  }
}

export function isDeletedId(collectionName: string, id: string): boolean {
  try {
    const key = DELETED_KEYS_PREFIX + collectionName;
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const list: string[] = JSON.parse(raw);
    return list.includes(id);
  } catch {
    return false;
  }
}

const PENDING_SYNC_PREFIX = 'ssp_pending_sync_';

export function markPendingSync(collectionName: string, id: string): void {
  try {
    const key = PENDING_SYNC_PREFIX + collectionName;
    const raw = localStorage.getItem(key);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(id)) {
      list.push(id);
      if (list.length > 300) list.shift();
      localStorage.setItem(key, JSON.stringify(list));
    }
  } catch (e) {
    console.warn('markPendingSync error:', e);
  }
}

export function clearPendingSync(collectionName: string, id: string): void {
  try {
    const key = PENDING_SYNC_PREFIX + collectionName;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const list: string[] = JSON.parse(raw);
    const filtered = list.filter((item) => item !== id);
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch (e) {
    console.warn('clearPendingSync error:', e);
  }
}

export function isPendingSync(collectionName: string, id: string): boolean {
  try {
    const key = PENDING_SYNC_PREFIX + collectionName;
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const list: string[] = JSON.parse(raw);
    return list.includes(id);
  } catch {
    return false;
  }
}

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed;
  } catch (err) {
    console.error(`Error reading ${key} from storage:`, err);
    return fallback;
  }
}

/**
 * Strips huge Base64 data URLs (> 50KB) from products/settings to protect localStorage quota.
 */
function sanitizeItemForLocalStorage<T>(value: T): T {
  if (!value) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeItemForLocalStorage(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const copy = { ...value } as any;
    // Check for heavy base64 strings in imageUrl or logoUrl
    if (
      typeof copy.imageUrl === 'string' &&
      copy.imageUrl.startsWith('data:image/') &&
      copy.imageUrl.length > 50000
    ) {
      copy.imageUrl = '';
    }
    if (
      typeof copy.logoUrl === 'string' &&
      copy.logoUrl.startsWith('data:image/') &&
      copy.logoUrl.length > 50000
    ) {
      copy.logoUrl = '';
    }
    return copy;
  }
  return value;
}

/**
 * Frees up localStorage quota by purging heavy base64 strings or old cache entries.
 */
export function freeStorageQuota(): void {
  try {
    // 1. Sanitize products if they contain bloated base64 images
    const rawProds = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    if (rawProds && rawProds.length > 600000) {
      try {
        const prods = JSON.parse(rawProds);
        if (Array.isArray(prods)) {
          const cleaned = prods.map((p) => {
            if (
              typeof p.imageUrl === 'string' &&
              p.imageUrl.startsWith('data:image/') &&
              p.imageUrl.length > 40000
            ) {
              return { ...p, imageUrl: '' };
            }
            return p;
          });
          localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(cleaned));
        }
      } catch (e) {
        console.warn('Prune bloated products warning:', e);
      }
    }

    // 2. Limit stock movements cache in localStorage to latest 150 items (all reside in Firestore)
    const rawMovs = localStorage.getItem(STORAGE_KEYS.STOCK_MOVEMENTS);
    if (rawMovs && rawMovs.length > 400000) {
      try {
        const movs = JSON.parse(rawMovs);
        if (Array.isArray(movs) && movs.length > 150) {
          localStorage.setItem(STORAGE_KEYS.STOCK_MOVEMENTS, JSON.stringify(movs.slice(0, 150)));
        }
      } catch (e) {
        console.warn('Prune movements warning:', e);
      }
    }

    // 3. Limit local sales cache to latest 200 items (all reside in Firestore)
    const rawSales = localStorage.getItem(STORAGE_KEYS.SALES);
    if (rawSales && rawSales.length > 800000) {
      try {
        const sales = JSON.parse(rawSales);
        if (Array.isArray(sales) && sales.length > 200) {
          localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(sales.slice(0, 200)));
        }
      } catch (e) {
        console.warn('Prune sales warning:', e);
      }
    }
  } catch (e) {
    console.warn('freeStorageQuota error:', e);
  }
}

// Clean bloated quota immediately on initialization
try {
  freeStorageQuota();
} catch {}

function safeSet<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`Initial safeSet quota warning for ${key}, running quota cleanup...`, err);

    // If quota exceeded, clean up and sanitize value
    try {
      freeStorageQuota();
      const sanitized = sanitizeItemForLocalStorage(value);
      localStorage.setItem(key, JSON.stringify(sanitized));
    } catch (secondErr) {
      console.error(`Error saving ${key} to storage after cleanup:`, secondErr);

      // Last resort fallback: strip images and non-critical fields to preserve essential business data
      if (Array.isArray(value)) {
        try {
          const minimal = (value as any[]).slice(0, 100).map((it) => {
            if (it && typeof it === 'object') {
              const stripped = { ...it };
              delete stripped.imageUrl;
              delete stripped.description;
              return stripped;
            }
            return it;
          });
          localStorage.setItem(key, JSON.stringify(minimal));
        } catch (finalErr) {
          console.error(`Final minimal save failed for ${key}:`, finalErr);
        }
      }
    }
  }
}

// ---------------- PRODUCTS ----------------
export function getProducts(): Product[] {
  return safeGet<Product[]>(STORAGE_KEYS.PRODUCTS, initialProducts);
}

export function saveProducts(products: Product[]): void {
  safeSet(STORAGE_KEYS.PRODUCTS, products);
}

export function addProduct(product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Product {
  const products = getProducts();
  const newProduct: Product = {
    ...product,
    id: 'prod-' + Date.now(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  unmarkDeletedId('products', newProduct.id);
  markPendingSync('products', newProduct.id);
  products.unshift(newProduct);
  saveProducts(products);

  // Cloud sync
  syncProductToFirestore(newProduct)
    .then(() => clearPendingSync('products', newProduct.id))
    .catch((e) => console.warn('Firestore syncProduct error:', e));
  broadcastSync('product', 'create', newProduct, newProduct.id);

  // Record opening stock movement if any
  if (newProduct.currentStock > 0) {
    addStockMovement({
      productId: newProduct.id,
      productName: newProduct.name,
      type: 'purchase',
      qtyChange: newProduct.currentStock,
      resultingStock: newProduct.currentStock,
      reason: 'প্রারম্ভিক স্টক এন্ট্রি',
    });
  }

  return newProduct;
}

export function updateProduct(id: string, updates: Partial<Product>): Product | null {
  const products = getProducts();
  let index = products.findIndex((p) => String(p.id) === String(id));

  // Fallback: match by SKU or barcode if ID reference shifted
  if (index === -1 && updates.sku) {
    index = products.findIndex((p) => p.sku === updates.sku);
  }
  if (index === -1 && updates.barcode) {
    index = products.findIndex((p) => p.barcode && p.barcode === updates.barcode);
  }

  const now = new Date().toISOString();
  let updatedProduct: Product;

  if (index !== -1) {
    const existing = products[index];
    const oldStock = Number(existing.currentStock) || 0;
    const newStock = updates.currentStock !== undefined ? Number(updates.currentStock) : oldStock;

    updatedProduct = {
      ...existing,
      ...updates,
      id: existing.id || id,
      updatedAt: now,
    };
    products[index] = updatedProduct;

    // Record stock adjustment movement if stock was changed during edit
    if (updates.currentStock !== undefined && newStock !== oldStock) {
      const diff = newStock - oldStock;
      addStockMovement({
        productId: updatedProduct.id,
        productName: updatedProduct.name,
        type: 'adjustment',
        qtyChange: diff,
        resultingStock: newStock,
        reason: 'পণ্য সম্পাদনায় স্টক পরিবর্তন',
      });
    }
  } else {
    // If not found in localStorage array, construct and add it
    updatedProduct = {
      id,
      name: updates.name || '',
      sku: updates.sku || '',
      barcode: updates.barcode || '',
      categoryName: updates.categoryName || (updates as any).category || 'সাধারণ',
      brandName: updates.brandName || '',
      unitName: updates.unitName || (updates as any).unit || 'pcs',
      supplierId: updates.supplierId,
      supplierName: updates.supplierName,
      purchasePrice: Number(updates.purchasePrice) || 0,
      salePrice: Number(updates.salePrice) || 0,
      wholesalePrice: Number(updates.wholesalePrice) || 0,
      specialPrice: Number(updates.specialPrice) || 0,
      minSalePrice: Number(updates.minSalePrice) || 0,
      vatRate: Number(updates.vatRate) || 0,
      currentStock: Number(updates.currentStock) || 0,
      minStock: Number(updates.minStock) || 5,
      maxStock: Number(updates.maxStock) || 100,
      status: updates.status || 'active',
      warranty: updates.warranty || '',
      expiryDate: updates.expiryDate || '',
      description: updates.description || '',
      imageUrl: updates.imageUrl || '',
      createdAt: updates.createdAt || now,
      updatedAt: now,
      ...updates,
    };
    products.unshift(updatedProduct);
  }

  saveProducts(products);

  // Unmark deleted if it was previously marked deleted
  unmarkDeletedId('products', updatedProduct.id);
  markPendingSync('products', updatedProduct.id);

  // Cloud sync
  syncProductToFirestore(updatedProduct)
    .then(() => clearPendingSync('products', updatedProduct.id))
    .catch((e) => console.warn('Firestore syncProduct error:', e));
  broadcastSync('product', 'update', updatedProduct, updatedProduct.id);

  return updatedProduct;
}

export function deleteProduct(id: string): boolean {
  markDeletedId('products', id);
  clearPendingSync('products', id);
  const products = getProducts();
  const filtered = products.filter((p) => p.id !== id);
  saveProducts(filtered);

  // Cloud sync
  deleteProductFromFirestore(id).catch((e) => console.warn('Firestore deleteProduct error:', e));
  broadcastSync('product', 'delete', { id }, id);

  return true;
}

// ---------------- STOCK ADJUSTMENT ----------------
export function adjustProductStock(productId: string, qtyChange: number, reason: string): boolean {
  const products = getProducts();
  const p = products.find((item) => item.id === productId);
  if (!p) return false;

  const newStock = Math.max(0, (p.currentStock || 0) + qtyChange);
  p.currentStock = newStock;
  p.updatedAt = new Date().toISOString();
  saveProducts(products);

  const newMov: StockMovement = {
    id: 'mov-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
    productId: p.id,
    productName: p.name,
    type: 'adjustment',
    qtyChange,
    resultingStock: newStock,
    reason,
    createdAt: new Date().toISOString(),
  };

  const allMovs = getStockMovements();
  allMovs.unshift(newMov);
  safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, allMovs);

  markPendingSync('products', p.id);
  // Atomic transaction to Firestore
  syncStockAdjustmentBatchToFirestore(p, newMov)
    .then(() => clearPendingSync('products', p.id))
    .catch((e) => console.warn('Firestore adjustStock sync error:', e));

  // Instant broadcast to all tabs
  broadcastSync('stock', 'update', { productId: p.id, newStock, product: p });

  return true;
}

// ---------------- SALES ----------------
export function getSales(): Sale[] {
  return safeGet<Sale[]>(STORAGE_KEYS.SALES, initialSales);
}

export function saveSales(sales: Sale[]): void {
  safeSet(STORAGE_KEYS.SALES, sales);
}

export function createSale(saleData: Omit<Sale, 'id' | 'createdAt'>): Sale {
  const sales = getSales();
  const newSale: Sale = {
    ...saleData,
    id: 'sale-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
    createdAt: new Date().toISOString(),
  };

  markPendingSync('sales', newSale.id);
  sales.unshift(newSale);
  saveSales(sales);

  // Deduct stocks and log movements
  const products = getProducts();
  const updatedProducts: Product[] = [];
  const movements: StockMovement[] = [];

  newSale.items.forEach((item) => {
    const prod = products.find((p) => p.id === item.productId);
    if (prod) {
      const resulting = Math.max(0, (prod.currentStock || 0) - item.qty);
      prod.currentStock = resulting;
      prod.updatedAt = new Date().toISOString();
      updatedProducts.push({ ...prod });

      const newMov: StockMovement = {
        id: 'mov-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
        productId: prod.id,
        productName: prod.name,
        type: 'sale',
        qtyChange: -item.qty,
        resultingStock: resulting,
        reason: `ইনভয়েস #${newSale.invoiceNo} বিক্রয়`,
        createdAt: new Date().toISOString(),
      };
      movements.push(newMov);
    }
  });
  saveProducts(products);

  if (movements.length > 0) {
    const allMovs = getStockMovements();
    movements.forEach((m) => allMovs.unshift(m));
    safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, allMovs);
  }

  // Update customer due and total purchase
  let updatedCustomer: Customer | undefined;
  if (newSale.customerId) {
    const customers = getCustomers();
    const cust = customers.find((c) => c.id === newSale.customerId);
    if (cust) {
      cust.totalPurchase = (cust.totalPurchase || 0) + newSale.total;
      cust.currentDue = (cust.currentDue || 0) + newSale.dueAmount;
      saveCustomers(customers);
      updatedCustomer = { ...cust };
    }
  }

  // ATOMIC FIRESTORE TRANSACTIONAL WRITE:
  // Uses live server deltas so simultaneous checkouts across devices stay consistent.
  syncSaleAndStockBatchToFirestore(newSale, updatedProducts, movements, updatedCustomer)
    .then(() => clearPendingSync('sales', newSale.id))
    .catch((e) => console.warn('Firestore syncSaleAndStockBatchToFirestore error:', e));

  // Instant broadcast to all tabs on this device
  broadcastSync('sale', 'create', newSale, newSale.id);
  broadcastSync('stock', 'update', { products: updatedProducts });

  return newSale;
}

export function deleteSale(saleId: string, restoreStock: boolean = true): boolean {
  markDeletedId('sales', saleId);
  clearPendingSync('sales', saleId);
  const sales = getSales();
  const targetSale = sales.find((s) => s.id === saleId);
  if (!targetSale) return false;

  const restoredProducts: Array<{ product: Product; qtyRestore: number }> = [];
  const movements: StockMovement[] = [];

  // 1. If restoreStock is true, return the sold quantities back to inventory
  if (restoreStock && Array.isArray(targetSale.items)) {
    const products = getProducts();
    const qtyByProd = new Map<string, number>();
    targetSale.items.forEach((item) => {
      qtyByProd.set(item.productId, (qtyByProd.get(item.productId) || 0) + (Number(item.qty) || 0));
    });

    qtyByProd.forEach((qtyRestore, productId) => {
      const prod = products.find((p) => p.id === productId);
      if (prod && qtyRestore > 0) {
        const resulting = (prod.currentStock || 0) + qtyRestore;
        prod.currentStock = resulting;
        prod.updatedAt = new Date().toISOString();
        restoredProducts.push({ product: { ...prod }, qtyRestore });
        movements.push({
          id: 'mov-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
          productId: prod.id,
          productName: prod.name,
          type: 'adjustment',
          qtyChange: qtyRestore,
          resultingStock: resulting,
          reason: `ইনভয়েস #${targetSale.invoiceNo} বাতিল/মুছে ফেলায় স্টক ফেরত`,
          createdAt: new Date().toISOString(),
        });
      }
    });
    saveProducts(products);

    if (movements.length > 0) {
      const allMovs = getStockMovements();
      movements.forEach((m) => allMovs.unshift(m));
      safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, allMovs);
    }
  }

  // 2. Adjust customer balances if sale had customerId
  let updatedCustomer: Customer | undefined;
  if (targetSale.customerId) {
    const customers = getCustomers();
    const cust = customers.find((c) => c.id === targetSale.customerId);
    if (cust) {
      cust.totalPurchase = Math.max(0, (cust.totalPurchase || 0) - (targetSale.total || 0));
      cust.currentDue = Math.max(0, (cust.currentDue || 0) - (targetSale.dueAmount || 0));
      saveCustomers(customers);
      updatedCustomer = { ...cust };
    }
  }

  // 3. Remove from sales list and sync atomically via Firestore transaction
  const updatedSales = sales.filter((s) => s.id !== saleId);
  saveSales(updatedSales);
  deleteSaleAndRestoreTransaction(
    targetSale,
    restoreStock,
    restoredProducts,
    movements,
    updatedCustomer
  ).catch((e) => console.warn('Firestore deleteSaleAndRestoreTransaction error:', e));

  broadcastSync('sale', 'delete', { id: saleId }, saleId);
  if (restoreStock) {
    broadcastSync('stock', 'update', { products: getProducts() });
  }

  return true;
}

export function updateSale(updatedSale: Sale, adjustStockDiff: boolean = true): Sale {
  const sales = getSales();
  const oldSale = sales.find((s) => s.id === updatedSale.id);

  const stockDeltas: Array<{ product: Product; qtyDelta: number }> = [];
  const movements: StockMovement[] = [];
  const customerDeltas: Array<{ customer: Customer; totalDelta: number; dueDelta: number }> = [];

  // 1. Stock delta adjustments (also accounts for status transition posted <-> returned)
  if (oldSale && adjustStockDiff) {
    const products = getProducts();
    const oldMultiplier = oldSale.status === 'returned' ? 0 : 1;
    const newMultiplier = updatedSale.status === 'returned' ? 0 : 1;

    const oldQtyMap: Record<string, number> = {};
    (oldSale.items || []).forEach((item) => {
      oldQtyMap[item.productId] = (oldQtyMap[item.productId] || 0) + item.qty * oldMultiplier;
    });

    const newQtyMap: Record<string, number> = {};
    (updatedSale.items || []).forEach((item) => {
      newQtyMap[item.productId] = (newQtyMap[item.productId] || 0) + item.qty * newMultiplier;
    });

    const allProdIds = new Set([...Object.keys(oldQtyMap), ...Object.keys(newQtyMap)]);
    allProdIds.forEach((pId) => {
      const oldQ = oldQtyMap[pId] || 0;
      const newQ = newQtyMap[pId] || 0;
      const diff = newQ - oldQ;
      if (diff !== 0) {
        const prod = products.find((p) => p.id === pId);
        if (prod) {
          const resulting = Math.max(0, (prod.currentStock || 0) - diff);
          prod.currentStock = resulting;
          prod.updatedAt = new Date().toISOString();
          stockDeltas.push({ product: { ...prod }, qtyDelta: diff });
          movements.push({
            id: 'mov-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
            productId: prod.id,
            productName: prod.name,
            type: 'adjustment',
            qtyChange: -diff,
            resultingStock: resulting,
            reason: `ইনভয়েস #${updatedSale.invoiceNo} এডিটে পরিমাণ/অবস্থা পরিবর্তন`,
            createdAt: new Date().toISOString(),
          });
        }
      }
    });
    saveProducts(products);

    if (movements.length > 0) {
      const allMovs = getStockMovements();
      movements.forEach((m) => allMovs.unshift(m));
      safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, allMovs);
    }
    broadcastSync('stock', 'update', { products });
  }

  // 2. Adjust customer balances if customer or amounts changed
  if (oldSale) {
    const customers = getCustomers();
    const oldActive = oldSale.status !== 'returned';
    const newActive = updatedSale.status !== 'returned';
    const oldTot = oldActive ? oldSale.total || 0 : 0;
    const oldDue = oldActive ? oldSale.dueAmount || 0 : 0;
    const newTot = newActive ? updatedSale.total || 0 : 0;
    const newDue = newActive ? updatedSale.dueAmount || 0 : 0;

    if (oldSale.customerId && oldSale.customerId === updatedSale.customerId) {
      const cust = customers.find((c) => c.id === oldSale.customerId);
      if (cust) {
        const totalDelta = newTot - oldTot;
        const dueDelta = newDue - oldDue;
        cust.totalPurchase = Math.max(0, (cust.totalPurchase || 0) + totalDelta);
        cust.currentDue = Math.max(0, (cust.currentDue || 0) + dueDelta);
        saveCustomers(customers);
        customerDeltas.push({ customer: { ...cust }, totalDelta, dueDelta });
      }
    } else {
      if (oldSale.customerId) {
        const oldCust = customers.find((c) => c.id === oldSale.customerId);
        if (oldCust) {
          oldCust.totalPurchase = Math.max(0, (oldCust.totalPurchase || 0) - oldTot);
          oldCust.currentDue = Math.max(0, (oldCust.currentDue || 0) - oldDue);
          customerDeltas.push({ customer: { ...oldCust }, totalDelta: -oldTot, dueDelta: -oldDue });
        }
      }
      if (updatedSale.customerId) {
        const newCust = customers.find((c) => c.id === updatedSale.customerId);
        if (newCust) {
          newCust.totalPurchase = (newCust.totalPurchase || 0) + newTot;
          newCust.currentDue = (newCust.currentDue || 0) + newDue;
          customerDeltas.push({ customer: { ...newCust }, totalDelta: newTot, dueDelta: newDue });
        }
      }
      saveCustomers(customers);
    }
  }

  // 3. Update sale in storage and commit atomic delta transaction to Firestore
  const stampedSale: Sale = { ...updatedSale, updatedAt: new Date().toISOString() };
  markPendingSync('sales', stampedSale.id);
  const newSales = sales.map((s) => (s.id === stampedSale.id ? stampedSale : s));
  saveSales(newSales);
  updateSaleDeltaTransaction(stampedSale, stockDeltas, movements, customerDeltas)
    .then(() => clearPendingSync('sales', stampedSale.id))
    .catch((e) => console.warn('Firestore updateSaleDeltaTransaction error:', e));

  broadcastSync('sale', 'update', stampedSale, stampedSale.id);

  return stampedSale;
}

// ---------------- PURCHASES ----------------
export function getPurchases(): Purchase[] {
  return safeGet<Purchase[]>(STORAGE_KEYS.PURCHASES, initialPurchases);
}

export function savePurchases(purchases: Purchase[]): void {
  safeSet(STORAGE_KEYS.PURCHASES, purchases);
}

export function createPurchase(purchaseData: Omit<Purchase, 'id' | 'createdAt'>): Purchase {
  const purchases = getPurchases();
  const newPurchase: Purchase = {
    ...purchaseData,
    id: 'pur-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
    createdAt: new Date().toISOString(),
  };

  markPendingSync('purchases', newPurchase.id);
  purchases.unshift(newPurchase);
  savePurchases(purchases);

  // Increase stock
  const products = getProducts();
  const updatedProducts: Product[] = [];
  const movements: StockMovement[] = [];

  newPurchase.items.forEach((item) => {
    const prod = products.find((p) => p.id === item.productId);
    if (prod) {
      const resulting = (prod.currentStock || 0) + item.qty;
      prod.currentStock = resulting;
      prod.updatedAt = new Date().toISOString();
      if (item.rate > 0) prod.purchasePrice = item.rate;
      updatedProducts.push({ ...prod });

      const newMov: StockMovement = {
        id: 'mov-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
        productId: prod.id,
        productName: prod.name,
        type: 'purchase',
        qtyChange: item.qty,
        resultingStock: resulting,
        reason: `ক্রয় চালান #${newPurchase.invoiceNo}`,
        createdAt: new Date().toISOString(),
      };
      movements.push(newMov);
    }
  });
  saveProducts(products);

  if (movements.length > 0) {
    const allMovs = getStockMovements();
    movements.forEach((m) => allMovs.unshift(m));
    safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, allMovs);
  }

  // Update supplier due & purchase
  let updatedSupplier: Supplier | undefined;
  if (newPurchase.supplierId) {
    const suppliers = getSuppliers();
    const sup = suppliers.find((s) => s.id === newPurchase.supplierId);
    if (sup) {
      sup.totalPurchase = (sup.totalPurchase || 0) + newPurchase.total;
      sup.currentDue = (sup.currentDue || 0) + newPurchase.dueAmount;
      saveSuppliers(suppliers);
      updatedSupplier = { ...sup };
    }
  }

  // Atomic transaction to Firestore
  syncPurchaseAndStockBatchToFirestore(newPurchase, updatedProducts, movements, updatedSupplier)
    .then(() => clearPendingSync('purchases', newPurchase.id))
    .catch((e) => console.warn('Firestore syncPurchaseAndStockBatchToFirestore error:', e));

  broadcastSync('purchase', 'create', newPurchase, newPurchase.id);
  broadcastSync('stock', 'update', { products: updatedProducts });

  return newPurchase;
}

// ---------------- CUSTOMERS ----------------
export function getCustomers(): Customer[] {
  return safeGet<Customer[]>(STORAGE_KEYS.CUSTOMERS, initialCustomers);
}

export function saveCustomers(customers: Customer[]): void {
  safeSet(STORAGE_KEYS.CUSTOMERS, customers);
}

export function addCustomer(data: Omit<Customer, 'id' | 'createdAt' | 'totalPurchase'>): Customer {
  const customers = getCustomers();
  const newCustomer: Customer = {
    ...data,
    id: 'cust-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
    totalPurchase: 0,
    currentDue: Number(data.currentDue || data.openingDue || 0),
    createdAt: new Date().toISOString(),
  };
  markPendingSync('customers', newCustomer.id);
  customers.unshift(newCustomer);
  saveCustomers(customers);

  syncCustomerToFirestore(newCustomer)
    .then(() => clearPendingSync('customers', newCustomer.id))
    .catch((e) => console.warn('Firestore customer sync error:', e));

  return newCustomer;
}

export function collectCustomerDue(customerId: string, amount: number, _method: string, _note?: string): boolean {
  const customers = getCustomers();
  const cust = customers.find((c) => c.id === customerId);
  if (!cust) return false;

  cust.currentDue = Math.max(0, (cust.currentDue || 0) - amount);
  saveCustomers(customers);
  collectCustomerDueTransaction(customerId, amount, { ...cust }).catch((e) =>
    console.warn('Firestore customer transaction sync error:', e)
  );

  return true;
}

// ---------------- SUPPLIERS ----------------
export function getSuppliers(): Supplier[] {
  return safeGet<Supplier[]>(STORAGE_KEYS.SUPPLIERS, initialSuppliers);
}

export function saveSuppliers(suppliers: Supplier[]): void {
  safeSet(STORAGE_KEYS.SUPPLIERS, suppliers);
}

export function addSupplier(data: Omit<Supplier, 'id' | 'createdAt' | 'totalPurchase'>): Supplier {
  const suppliers = getSuppliers();
  const newSupplier: Supplier = {
    ...data,
    id: 'sup-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
    totalPurchase: 0,
    currentDue: Number(data.currentDue || data.openingDue || 0),
    createdAt: new Date().toISOString(),
  };
  markPendingSync('suppliers', newSupplier.id);
  suppliers.unshift(newSupplier);
  saveSuppliers(suppliers);

  syncSupplierToFirestore(newSupplier)
    .then(() => clearPendingSync('suppliers', newSupplier.id))
    .catch((e) => console.warn('Firestore supplier sync error:', e));

  return newSupplier;
}

export function paySupplierDue(supplierId: string, amount: number, _method: string, _note?: string): boolean {
  const suppliers = getSuppliers();
  const sup = suppliers.find((s) => s.id === supplierId);
  if (!sup) return false;

  sup.currentDue = Math.max(0, (sup.currentDue || 0) - amount);
  saveSuppliers(suppliers);
  paySupplierDueTransaction(supplierId, amount, { ...sup }).catch((e) =>
    console.warn('Firestore supplier transaction sync error:', e)
  );

  return true;
}

// ---------------- STOCK MOVEMENTS ----------------
export function getStockMovements(): StockMovement[] {
  return safeGet<StockMovement[]>(STORAGE_KEYS.STOCK_MOVEMENTS, initialStockMovements);
}

export function saveStockMovements(movements: StockMovement[]): void {
  safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, movements);
}

export function addStockMovement(movement: Omit<StockMovement, 'id' | 'createdAt'>): void {
  const list = getStockMovements();
  const newMov: StockMovement = {
    ...movement,
    id: 'mov-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
    createdAt: new Date().toISOString(),
  };
  markPendingSync('stockMovements', newMov.id);
  list.unshift(newMov);
  safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, list);

  syncStockMovementToFirestore(newMov)
    .then(() => clearPendingSync('stockMovements', newMov.id))
    .catch((e) => console.warn('Firestore movement sync error:', e));
}

// ---------------- SETTINGS ----------------
export function getShopSettings(): ShopSettings {
  const current = safeGet<ShopSettings>(STORAGE_KEYS.SETTINGS, initialShopSettings);
  if (!current || !current.shopName || current.shopName === 'স্মার্টশপ জেনারেল স্টোর') {
    const upgraded: ShopSettings = {
      ...initialShopSettings,
      ...(current || {}),
      shopName: initialShopSettings.shopName,
      ownerName: initialShopSettings.ownerName,
      phone: initialShopSettings.phone,
      email: initialShopSettings.email,
      address: initialShopSettings.address,
      invoiceFooter: initialShopSettings.invoiceFooter,
    };
    safeSet(STORAGE_KEYS.SETTINGS, upgraded);
    return upgraded;
  }
  return current;
}

export function saveShopSettingsLocal(settings: ShopSettings): void {
  safeSet(STORAGE_KEYS.SETTINGS, settings);
}

export function saveShopSettings(settings: ShopSettings): void {
  saveShopSettingsLocal(settings);
  syncShopSettingsToFirestore(settings).catch((e) => console.warn('Firestore settings sync error:', e));
}

export function resetToDemoData(): void {
  safeSet(STORAGE_KEYS.PRODUCTS, initialProducts);
  safeSet(STORAGE_KEYS.CUSTOMERS, initialCustomers);
  safeSet(STORAGE_KEYS.SUPPLIERS, initialSuppliers);
  safeSet(STORAGE_KEYS.SALES, initialSales);
  safeSet(STORAGE_KEYS.PURCHASES, initialPurchases);
  safeSet(STORAGE_KEYS.SETTINGS, initialShopSettings);
  safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, initialStockMovements);
}

export function clearAllData(): void {
  safeSet(STORAGE_KEYS.PRODUCTS, []);
  safeSet(STORAGE_KEYS.CUSTOMERS, []);
  safeSet(STORAGE_KEYS.SUPPLIERS, []);
  safeSet(STORAGE_KEYS.SALES, []);
  safeSet(STORAGE_KEYS.PURCHASES, []);
  safeSet(STORAGE_KEYS.STOCK_MOVEMENTS, []);
}

export function purgeMockData(): void {
  // Manual purge helper if requested from Settings
  try {
    clearAllData();
  } catch (e) {
    console.warn('purgeMockData error:', e);
  }
}

// Do not auto-purge on module load so user's saved entries remain intact

