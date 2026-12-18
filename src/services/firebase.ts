import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  doc,
  getDocFromServer,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  limit,
  orderBy,
  runTransaction,
  enableNetwork,
  setLogLevel,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { Product, Sale, Purchase, Customer, Supplier, StockMovement, ShopSettings } from '../types';

// Suppress internal Firestore network connection/retry logs from polluting console error triggers
try {
  setLogLevel('silent');
} catch {
  // Ignore if already set
}

// Initialize Firebase
export const app = initializeApp(firebaseConfig);

// Initialize Firestore with robust in-memory cache to prevent IndexedDB quota & target assertion errors
function initFirestoreInstance() {
  const dbId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        ignoreUndefinedProperties: true,
      },
      dbId
    );
  } catch (err) {
    console.warn('initializeFirestore fallback:', err);
    return getFirestore(app, dbId);
  }
}

export const db = initFirestoreInstance();
export const auth = getAuth(app);

// Helper to recursively strip undefined properties without converting them into null
export function sanitizeDocData<T>(obj: T): T {
  if (obj === null || obj === undefined) {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => sanitizeDocData(item)) as unknown as T;
  }
  if (typeof obj === 'object') {
    const clean: Record<string, any> = {};
    Object.entries(obj as Record<string, any>).forEach(([key, value]) => {
      if (value !== undefined) {
        clean[key] = sanitizeDocData(value);
      }
    });
    return clean as T;
  }
  return obj;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMessage = error instanceof Error ? error.message : String(error);
  const errCode = (error as { code?: string })?.code || '';

  const errInfo: FirestoreErrorInfo = {
    error: errMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };

  const isPermissionError =
    errCode === 'permission-denied' ||
    errMessage.toLowerCase().includes('permission') ||
    errMessage.toLowerCase().includes('insufficient');

  if (isPermissionError) {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  } else {
    console.warn(`Firestore Notice [${operationType}] at [${path || 'unknown'}]:`, errMessage);
  }
}

// Test cloud connection using live server read (called only when signed in)
export async function testConnection(): Promise<boolean> {
  if (!auth.currentUser) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error: unknown) {
    const errObj = error as { code?: string; message?: string };
    const msg = errObj?.message || '';
    if (
      errObj?.code === 'unavailable' ||
      errObj?.code === 'permission-denied' ||
      msg.includes('the client is offline') ||
      msg.includes('unavailable') ||
      msg.includes('Could not reach Cloud Firestore backend')
    ) {
      return false;
    }
    return true;
  }
}

// ---------------- FIRESTORE REAL-TIME SYNC HELPERS ----------------

const QUERY_DOC_LIMIT = 500;

export function subscribeToProducts(
  onUpdate: (products: Product[]) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    query(collection(db, 'products'), limit(QUERY_DOC_LIMIT)),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as Product);
      onUpdate(items);
    },
    (error) => {
      console.warn('subscribeToProducts notice:', error?.message || error);
      onError?.(error);
    }
  );
}

export function subscribeToSales(
  onUpdate: (sales: Sale[]) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(QUERY_DOC_LIMIT)),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as Sale);
      onUpdate(items);
    },
    (error) => {
      console.warn('subscribeToSales notice:', error?.message || error);
      onError?.(error);
    }
  );
}

export function subscribeToPurchases(
  onUpdate: (purchases: Purchase[]) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    query(collection(db, 'purchases'), orderBy('createdAt', 'desc'), limit(QUERY_DOC_LIMIT)),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as Purchase);
      onUpdate(items);
    },
    (error) => {
      console.warn('subscribeToPurchases notice:', error?.message || error);
      onError?.(error);
    }
  );
}

export function subscribeToCustomers(
  onUpdate: (customers: Customer[]) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    query(collection(db, 'customers'), limit(QUERY_DOC_LIMIT)),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as Customer);
      onUpdate(items);
    },
    (error) => {
      console.warn('subscribeToCustomers notice:', error?.message || error);
      onError?.(error);
    }
  );
}

export function subscribeToSuppliers(
  onUpdate: (suppliers: Supplier[]) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    query(collection(db, 'suppliers'), limit(QUERY_DOC_LIMIT)),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as Supplier);
      onUpdate(items);
    },
    (error) => {
      console.warn('subscribeToSuppliers notice:', error?.message || error);
      onError?.(error);
    }
  );
}

export function subscribeToStockMovements(
  onUpdate: (movements: StockMovement[]) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(QUERY_DOC_LIMIT)),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as StockMovement);
      onUpdate(items);
    },
    (error) => {
      console.warn('subscribeToStockMovements notice:', error?.message || error);
      onError?.(error);
    }
  );
}

export function subscribeToShopSettings(
  onUpdate: (settings: ShopSettings) => void,
  onError?: (err: any) => void
) {
  return onSnapshot(
    doc(db, 'shopSettings', 'default'),
    (snapshot) => {
      if (snapshot.exists()) {
        onUpdate(snapshot.data() as ShopSettings);
      }
    },
    (error) => {
      console.warn('subscribeToShopSettings notice:', error?.message || error);
      onError?.(error);
    }
  );
}

// Write/Sync helpers
export async function syncProductToFirestore(product: Product): Promise<void> {
  try {
    const clean = sanitizeDocData(product);
    await setDoc(doc(db, 'products', product.id), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function deleteProductFromFirestore(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
  }
}

export async function syncSaleToFirestore(sale: Sale): Promise<void> {
  try {
    const clean = sanitizeDocData(sale);
    await setDoc(doc(db, 'sales', sale.id), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sales/${sale.id}`);
  }
}

export async function deleteSaleFromFirestore(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sales', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sales/${id}`);
  }
}

export async function syncPurchaseToFirestore(purchase: Purchase): Promise<void> {
  try {
    const clean = sanitizeDocData(purchase);
    await setDoc(doc(db, 'purchases', purchase.id), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `purchases/${purchase.id}`);
  }
}

export async function syncCustomerToFirestore(customer: Customer): Promise<void> {
  try {
    const clean = sanitizeDocData(customer);
    await setDoc(doc(db, 'customers', customer.id), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${customer.id}`);
  }
}

export async function syncSupplierToFirestore(supplier: Supplier): Promise<void> {
  try {
    const clean = sanitizeDocData(supplier);
    await setDoc(doc(db, 'suppliers', supplier.id), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${supplier.id}`);
  }
}

export async function syncStockMovementToFirestore(movement: StockMovement): Promise<void> {
  try {
    const clean = sanitizeDocData(movement);
    await setDoc(doc(db, 'stockMovements', movement.id), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stockMovements/${movement.id}`);
  }
}

export async function syncShopSettingsToFirestore(settings: ShopSettings): Promise<void> {
  try {
    const clean = sanitizeDocData(settings);
    await setDoc(doc(db, 'shopSettings', 'default'), clean, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'shopSettings/default');
  }
}

// ---------------- ATOMIC TRANSACTIONAL MULTI-DEVICE SYNC HELPERS ----------------

/**
 * Atomically commits a sale, delta-adjusted product stock deductions,
 * stock movement logs, and delta-adjusted customer balances in a Firestore transaction.
 */
export async function syncSaleAndStockBatchToFirestore(
  sale: Sale,
  updatedProducts: Product[],
  stockMovements: StockMovement[],
  updatedCustomer?: Customer
): Promise<void> {
  try {
    const qtyByProd = new Map<string, number>();
    (sale.items || []).forEach((it) => {
      qtyByProd.set(it.productId, (qtyByProd.get(it.productId) || 0) + (Number(it.qty) || 0));
    });

    await runTransaction(db, async (tx) => {
      const prodSnaps = await Promise.all(
        updatedProducts.map((prod) => tx.get(doc(db, 'products', prod.id)))
      );
      const custRef = updatedCustomer ? doc(db, 'customers', updatedCustomer.id) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      const nowIso = new Date().toISOString();
      const resultingStockByProd = new Map<string, number>();

      // Write sale
      tx.set(doc(db, 'sales', sale.id), sanitizeDocData(sale), { merge: true });

      // Apply transactional stock deltas
      updatedProducts.forEach((prod, idx) => {
        const snap = prodSnaps[idx];
        const qtySold = qtyByProd.get(prod.id) || 0;
        const baseStock = snap.exists()
          ? Number(snap.data()?.currentStock) || 0
          : (Number(prod.currentStock) || 0) + qtySold;
        const nextStock = Math.max(0, baseStock - qtySold);
        resultingStockByProd.set(prod.id, nextStock);

        tx.set(
          doc(db, 'products', prod.id),
          sanitizeDocData({
            ...prod,
            currentStock: nextStock,
            updatedAt: nowIso,
          }),
          { merge: true }
        );
      });

      // Write movements with server-consistent resultingStock
      stockMovements.forEach((mov) => {
        const serverStock = resultingStockByProd.get(mov.productId);
        tx.set(
          doc(db, 'stockMovements', mov.id),
          sanitizeDocData({
            ...mov,
            resultingStock: serverStock !== undefined ? serverStock : mov.resultingStock,
          }),
          { merge: true }
        );
      });

      // Apply transactional customer delta
      if (updatedCustomer && custRef) {
        const nextTotalPurchase = custSnap?.exists()
          ? (Number(custSnap.data()?.totalPurchase) || 0) + (sale.total || 0)
          : updatedCustomer.totalPurchase;
        const nextDue = custSnap?.exists()
          ? Math.max(0, (Number(custSnap.data()?.currentDue) || 0) + (sale.dueAmount || 0))
          : updatedCustomer.currentDue;

        tx.set(
          custRef,
          sanitizeDocData({
            ...updatedCustomer,
            totalPurchase: nextTotalPurchase,
            currentDue: nextDue,
          }),
          { merge: true }
        );
      }
    });
  } catch (err) {
    console.error('Error in syncSaleAndStockBatchToFirestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `sales_batch/${sale.id}`);
    throw err;
  }
}

/**
 * Atomically commits a manual stock adjustment using transactional delta math.
 */
export async function syncStockAdjustmentBatchToFirestore(
  product: Product,
  movement: StockMovement
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const prodRef = doc(db, 'products', product.id);
      const prodSnap = await tx.get(prodRef);

      const baseStock = prodSnap.exists()
        ? Number(prodSnap.data()?.currentStock) || 0
        : Math.max(0, (Number(product.currentStock) || 0) - movement.qtyChange);
      const nextStock = Math.max(0, baseStock + movement.qtyChange);

      tx.set(
        prodRef,
        sanitizeDocData({
          ...product,
          currentStock: nextStock,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );

      tx.set(
        doc(db, 'stockMovements', movement.id),
        sanitizeDocData({
          ...movement,
          resultingStock: nextStock,
        }),
        { merge: true }
      );
    });
  } catch (err) {
    console.error('Error in syncStockAdjustmentBatchToFirestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `stock_adjust_batch/${product.id}`);
    throw err;
  }
}

/**
 * Atomically commits a purchase invoice, delta-increased product stocks, movements, and supplier balance.
 */
export async function syncPurchaseAndStockBatchToFirestore(
  purchase: Purchase,
  updatedProducts: Product[],
  stockMovements: StockMovement[],
  updatedSupplier?: Supplier
): Promise<void> {
  try {
    const qtyByProd = new Map<string, number>();
    (purchase.items || []).forEach((it) => {
      qtyByProd.set(it.productId, (qtyByProd.get(it.productId) || 0) + (Number(it.qty) || 0));
    });

    await runTransaction(db, async (tx) => {
      const prodSnaps = await Promise.all(
        updatedProducts.map((prod) => tx.get(doc(db, 'products', prod.id)))
      );
      const supRef = updatedSupplier ? doc(db, 'suppliers', updatedSupplier.id) : null;
      const supSnap = supRef ? await tx.get(supRef) : null;

      const nowIso = new Date().toISOString();
      const resultingStockByProd = new Map<string, number>();

      tx.set(doc(db, 'purchases', purchase.id), sanitizeDocData(purchase), { merge: true });

      updatedProducts.forEach((prod, idx) => {
        const snap = prodSnaps[idx];
        const qtyAdded = qtyByProd.get(prod.id) || 0;
        const baseStock = snap.exists()
          ? Number(snap.data()?.currentStock) || 0
          : Math.max(0, (Number(prod.currentStock) || 0) - qtyAdded);
        const nextStock = Math.max(0, baseStock + qtyAdded);
        resultingStockByProd.set(prod.id, nextStock);

        tx.set(
          doc(db, 'products', prod.id),
          sanitizeDocData({
            ...prod,
            currentStock: nextStock,
            updatedAt: nowIso,
          }),
          { merge: true }
        );
      });

      stockMovements.forEach((mov) => {
        const serverStock = resultingStockByProd.get(mov.productId);
        tx.set(
          doc(db, 'stockMovements', mov.id),
          sanitizeDocData({
            ...mov,
            resultingStock: serverStock !== undefined ? serverStock : mov.resultingStock,
          }),
          { merge: true }
        );
      });

      if (updatedSupplier && supRef) {
        const nextTotalPurchase = supSnap?.exists()
          ? (Number(supSnap.data()?.totalPurchase) || 0) + (purchase.total || 0)
          : updatedSupplier.totalPurchase;
        const nextDue = supSnap?.exists()
          ? Math.max(0, (Number(supSnap.data()?.currentDue) || 0) + (purchase.dueAmount || 0))
          : updatedSupplier.currentDue;

        tx.set(
          supRef,
          sanitizeDocData({
            ...updatedSupplier,
            totalPurchase: nextTotalPurchase,
            currentDue: nextDue,
          }),
          { merge: true }
        );
      }
    });
  } catch (err) {
    console.error('Error in syncPurchaseAndStockBatchToFirestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `purchase_batch/${purchase.id}`);
    throw err;
  }
}

export async function collectCustomerDueTransaction(
  customerId: string,
  amount: number,
  fallbackCustomer: Customer
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'customers', customerId);
      const snap = await tx.get(ref);
      const baseDue = snap.exists()
        ? Number(snap.data()?.currentDue) || 0
        : (Number(fallbackCustomer.currentDue) || 0) + amount;
      tx.set(
        ref,
        sanitizeDocData({
          ...fallbackCustomer,
          currentDue: Math.max(0, baseDue - amount),
        }),
        { merge: true }
      );
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${customerId}`);
  }
}

export async function paySupplierDueTransaction(
  supplierId: string,
  amount: number,
  fallbackSupplier: Supplier
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'suppliers', supplierId);
      const snap = await tx.get(ref);
      const baseDue = snap.exists()
        ? Number(snap.data()?.currentDue) || 0
        : (Number(fallbackSupplier.currentDue) || 0) + amount;
      tx.set(
        ref,
        sanitizeDocData({
          ...fallbackSupplier,
          currentDue: Math.max(0, baseDue - amount),
        }),
        { merge: true }
      );
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${supplierId}`);
  }
}

export async function deleteSaleAndRestoreTransaction(
  targetSale: Sale,
  restoreStock: boolean,
  restoredProducts: Array<{ product: Product; qtyRestore: number }>,
  movements: StockMovement[],
  customerFallback?: Customer
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const prodSnaps = restoreStock
        ? await Promise.all(restoredProducts.map((r) => tx.get(doc(db, 'products', r.product.id))))
        : [];
      const custRef = targetSale.customerId ? doc(db, 'customers', targetSale.customerId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      const nowIso = new Date().toISOString();
      const resultingByProd = new Map<string, number>();

      if (restoreStock) {
        restoredProducts.forEach(({ product, qtyRestore }, idx) => {
          const snap = prodSnaps[idx];
          const baseStock = snap?.exists()
            ? Number(snap.data()?.currentStock) || 0
            : Math.max(0, (Number(product.currentStock) || 0) - qtyRestore);
          const nextStock = Math.max(0, baseStock + qtyRestore);
          resultingByProd.set(product.id, nextStock);

          tx.set(
            doc(db, 'products', product.id),
            sanitizeDocData({
              ...product,
              currentStock: nextStock,
              updatedAt: nowIso,
            }),
            { merge: true }
          );
        });
      }

      movements.forEach((mov) => {
        const srvStock = resultingByProd.get(mov.productId);
        tx.set(
          doc(db, 'stockMovements', mov.id),
          sanitizeDocData({
            ...mov,
            resultingStock: srvStock !== undefined ? srvStock : mov.resultingStock,
          }),
          { merge: true }
        );
      });

      if (custRef && customerFallback) {
        const nextTotalPurchase = custSnap?.exists()
          ? Math.max(0, (Number(custSnap.data()?.totalPurchase) || 0) - (targetSale.total || 0))
          : customerFallback.totalPurchase;
        const nextDue = custSnap?.exists()
          ? Math.max(0, (Number(custSnap.data()?.currentDue) || 0) - (targetSale.dueAmount || 0))
          : customerFallback.currentDue;

        tx.set(
          custRef,
          sanitizeDocData({
            ...customerFallback,
            totalPurchase: nextTotalPurchase,
            currentDue: nextDue,
          }),
          { merge: true }
        );
      }

      tx.delete(doc(db, 'sales', targetSale.id));
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sales/${targetSale.id}`);
  }
}

export async function updateSaleDeltaTransaction(
  updatedSale: Sale,
  stockDeltas: Array<{ product: Product; qtyDelta: number }>,
  movements: StockMovement[],
  customerDeltas: Array<{ customer: Customer; totalDelta: number; dueDelta: number }>
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const prodSnaps = await Promise.all(
        stockDeltas.map((d) => tx.get(doc(db, 'products', d.product.id)))
      );
      const custSnaps = await Promise.all(
        customerDeltas.map((c) => tx.get(doc(db, 'customers', c.customer.id)))
      );

      const nowIso = new Date().toISOString();
      const resultingByProd = new Map<string, number>();

      stockDeltas.forEach(({ product, qtyDelta }, idx) => {
        const snap = prodSnaps[idx];
        const baseStock = snap.exists()
          ? Number(snap.data()?.currentStock) || 0
          : (Number(product.currentStock) || 0) + qtyDelta;
        const nextStock = Math.max(0, baseStock - qtyDelta);
        resultingByProd.set(product.id, nextStock);

        tx.set(
          doc(db, 'products', product.id),
          sanitizeDocData({
            ...product,
            currentStock: nextStock,
            updatedAt: nowIso,
          }),
          { merge: true }
        );
      });

      movements.forEach((mov) => {
        const srvStock = resultingByProd.get(mov.productId);
        tx.set(
          doc(db, 'stockMovements', mov.id),
          sanitizeDocData({
            ...mov,
            resultingStock: srvStock !== undefined ? srvStock : mov.resultingStock,
          }),
          { merge: true }
        );
      });

      customerDeltas.forEach(({ customer, totalDelta, dueDelta }, idx) => {
        const snap = custSnaps[idx];
        const nextTotal = snap.exists()
          ? Math.max(0, (Number(snap.data()?.totalPurchase) || 0) + totalDelta)
          : customer.totalPurchase;
        const nextDue = snap.exists()
          ? Math.max(0, (Number(snap.data()?.currentDue) || 0) + dueDelta)
          : customer.currentDue;

        tx.set(
          doc(db, 'customers', customer.id),
          sanitizeDocData({
            ...customer,
            totalPurchase: nextTotal,
            currentDue: nextDue,
          }),
          { merge: true }
        );
      });

      tx.set(doc(db, 'sales', updatedSale.id), sanitizeDocData(updatedSale), { merge: true });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sales/${updatedSale.id}`);
  }
}

/**
 * Re-enables Firestore network connection immediately.
 */
export async function reconnectFirestoreNetwork(): Promise<boolean> {
  try {
    await enableNetwork(db);
    return true;
  } catch (err) {
    console.warn('reconnectFirestoreNetwork notice:', err);
    return false;
  }
}

/**
 * Fetches the latest confirmed cloud collections from Firestore server (bounded to recent 500 records).
 */
export async function fetchLatestCloudData(): Promise<{
  products: Product[];
  sales: Sale[];
  stockMovements: StockMovement[];
}> {
  if (!auth.currentUser) {
    return { products: [], sales: [], stockMovements: [] };
  }
  try {
    const [prodSnap, saleSnap, movSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), limit(QUERY_DOC_LIMIT))),
      getDocs(query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(QUERY_DOC_LIMIT))),
      getDocs(query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(QUERY_DOC_LIMIT))),
    ]);

    const products = prodSnap.docs
      .map((d) => d.data() as Product)
      .filter((p) => !isLegacyMockId(p.id));
    const sales = saleSnap.docs
      .map((d) => d.data() as Sale)
      .filter((s) => !isLegacyMockId(s.id));
    const stockMovements = movSnap.docs
      .map((d) => d.data() as StockMovement)
      .filter((m) => !isLegacyMockId(m.id));

    return { products, sales, stockMovements };
  } catch (err) {
    console.warn('fetchLatestCloudData error:', err);
    return { products: [], sales: [], stockMovements: [] };
  }
}

// Clear mock data helper across all collections
export async function clearFirestoreCollection(collectionName: string): Promise<void> {
  try {
    const colRef = collection(db, collectionName);
    const snap = await getDocs(colRef);
    const deletePromises = snap.docs.map((d) => deleteDoc(d.ref));
    await Promise.all(deletePromises);
  } catch (err) {
    console.warn(`Error clearing Firestore collection ${collectionName}:`, err);
  }
}

export function isLegacyMockId(id: string): boolean {
  return /^(prod|sale|pur|cust|sup|mov)-\d{1,3}$/.test(id);
}

export async function purgeLegacyMockDataFromFirestore(): Promise<void> {
  const collections = ['products', 'sales', 'purchases', 'customers', 'suppliers', 'stockMovements'];
  for (const col of collections) {
    try {
      const snap = await getDocs(collection(db, col));
      const deletePromises = snap.docs
        .filter((d) => isLegacyMockId(d.id))
        .map((d) => deleteDoc(d.ref));
      if (deletePromises.length > 0) {
        await Promise.all(deletePromises);
      }
    } catch (err) {
      console.warn(`Purging mock data error for ${col}:`, err);
    }
  }
}

export async function clearAllFirestoreMockData(): Promise<void> {
  await Promise.all([
    clearFirestoreCollection('products'),
    clearFirestoreCollection('sales'),
    clearFirestoreCollection('purchases'),
    clearFirestoreCollection('customers'),
    clearFirestoreCollection('suppliers'),
    clearFirestoreCollection('stockMovements'),
  ]);
}
