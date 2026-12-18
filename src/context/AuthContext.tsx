import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut as fbSignOut,
} from 'firebase/auth';
import {
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  onSnapshot,
  deleteDoc,
  deleteField,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db } from '../services/firebase';
import { UserProfile, StaffAccount, DESIGNATED_ADMIN_EMAILS, isDesignatedAdminEmail } from '../types';

function generatePinSalt(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashStaffPin(pin: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${salt}:${pin.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function stripStaffSecrets(staff: StaffAccount): StaffAccount {
  const { pin: _pin, pinHash: _hash, pinSalt: _salt, ...safe } = staff;
  return safe;
}

interface AuthContextType {
  currentUser: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  isSuperAdmin: boolean;
  isAdminOrSuperAdmin: boolean;
  isPOSAuthorized: boolean;

  canViewBuyPrice: boolean;
  canManageStaff: boolean;

  // Staff accounts management
  staffAccounts: StaffAccount[];
  loadingStaff: boolean;
  createStaffAccount: (data: {
    staffCode: string;
    name: string;
    pin: string;
    role: 'admin' | 'cashier' | 'seller';
    phone?: string;
  }) => Promise<void>;
  deleteStaffAccount: (id: string) => Promise<void>;
  updateStaffAccount: (id: string, updates: Partial<StaffAccount>) => Promise<void>;
  loginWithStaffCode: (staffCode: string, pin: string) => Promise<void>;

  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (
    name: string,
    email: string,
    pass: string,
    role?: 'super_admin' | 'admin' | 'cashier' | 'seller'
  ) => Promise<void>;
  quickCashierLogin: (name: string, role?: 'cashier' | 'seller' | 'admin' | 'super_admin') => Promise<void>;
  updateCurrentSellerName: (newName: string) => Promise<void>;
  logout: () => Promise<void>;
  sellerName: string;
  hasAnySuperAdmin: boolean;
}

const LOCAL_SELLER_KEY = 'smartshop_active_seller_profile';
const LOCAL_STAFF_KEY = 'smartshop_staff_accounts_cache';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_SELLER_KEY);
      if (!cached) return null;
      const parsed = JSON.parse(cached) as UserProfile;
      // Never trust elevated flags cached in localStorage without verified designated email
      return {
        ...parsed,
        isDesignatedAdmin: isDesignatedAdminEmail(parsed.email),
      };
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [hasAnySuperAdmin, setHasAnySuperAdmin] = useState(DESIGNATED_ADMIN_EMAILS.length > 0);

  // Staff accounts (in-memory may hold pinHash/pinSalt from Firestore when signed in; localStorage omits secrets)
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_STAFF_KEY);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [loadingStaff, setLoadingStaff] = useState(false);

  // Sync profile to localStorage and (only when UID matches authenticated Firebase user) to Firestore
  const persistProfile = async (profile: UserProfile, firebaseUser: User | null = currentUser) => {
    setUserProfile(profile);
    try {
      localStorage.setItem(LOCAL_SELLER_KEY, JSON.stringify(profile));
      if (firebaseUser && profile.uid === firebaseUser.uid) {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          {
            uid: profile.uid,
            email: profile.email || null,
            displayName: profile.displayName || 'বিক্রেতা',
            photoURL: profile.photoURL || null,
            role: profile.role || 'cashier',
            isDesignatedAdmin: isDesignatedAdminEmail(firebaseUser.email),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }
    } catch (e) {
      console.warn('Could not persist profile:', e);
    }
  };

  // Real-time Staff Accounts listener (only attached when Firebase auth is active)
  useEffect(() => {
    if (!currentUser) {
      setLoadingStaff(false);
      return;
    }

    setLoadingStaff(true);
    let unsub = () => {};
    try {
      unsub = onSnapshot(
        collection(db, 'staff_accounts'),
        (snapshot) => {
          const list: StaffAccount[] = [];
          snapshot.forEach((d) => {
            const data = d.data() as StaffAccount;
            if (data && data.staffCode) {
              list.push({ ...data, id: d.id });
            }
          });
          list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setStaffAccounts(list);
          try {
            // Persist non-secret metadata only in localStorage
            localStorage.setItem(LOCAL_STAFF_KEY, JSON.stringify(list.map(stripStaffSecrets)));
          } catch (e) {
            console.warn('Local staff save warning:', e);
          }
          setLoadingStaff(false);
        },
        (err) => {
          console.warn('Staff accounts listener warning:', err);
          setLoadingStaff(false);
        }
      );
    } catch (err) {
      console.warn('Staff listener setup error:', err);
      setLoadingStaff(false);
    }

    return () => unsub();
  }, [currentUser]);

  // Listen to Firebase Authentication state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        const isDesignated = isDesignatedAdminEmail(user.email);
        if (isDesignated) {
          setHasAnySuperAdmin(true);
        }

        // Preserve active counter shift profile if operator already switched to staff/quick cashier on this terminal
        try {
          const cachedRaw = localStorage.getItem(LOCAL_SELLER_KEY);
          if (cachedRaw) {
            const cachedProfile = JSON.parse(cachedRaw) as UserProfile;
            if (
              cachedProfile &&
              (cachedProfile.staffCode ||
                cachedProfile.uid?.startsWith('staff-') ||
                cachedProfile.uid?.startsWith('seller-') ||
                cachedProfile.uid?.startsWith('quick-'))
            ) {
              setUserProfile({
                ...cachedProfile,
                isDesignatedAdmin: false,
              });
              setLoading(false);
              return;
            }
          }
        } catch {}

        try {
          const userDocRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userDocRef);

          if (snap.exists()) {
            const data = snap.data() as UserProfile;
            const resolvedRole = isDesignated ? 'super_admin' : data.role || 'cashier';
            const updatedProfile: UserProfile = {
              uid: user.uid,
              displayName: data.displayName || user.displayName || user.email?.split('@')[0] || 'বিক্রেতা',
              email: user.email,
              photoURL: user.photoURL,
              role: resolvedRole,
              isDesignatedAdmin: isDesignated,
            };
            setUserProfile(updatedProfile);
            localStorage.setItem(LOCAL_SELLER_KEY, JSON.stringify(updatedProfile));
          } else {
            const defaultRole: UserProfile['role'] = isDesignated ? 'super_admin' : 'cashier';
            const newProfile: UserProfile = {
              uid: user.uid,
              displayName: user.displayName || user.email?.split('@')[0] || (isDesignated ? 'সুপার এডমিন' : 'বিক্রেতা'),
              email: user.email,
              photoURL: user.photoURL,
              role: defaultRole,
              isDesignatedAdmin: isDesignated,
            };
            await persistProfile(newProfile, user);
          }
        } catch (err) {
          console.warn('Error fetching user profile doc:', err);
          const fallbackProfile: UserProfile = {
            uid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'বিক্রেতা',
            email: user.email,
            photoURL: user.photoURL,
            role: isDesignated ? 'super_admin' : 'cashier',
            isDesignatedAdmin: isDesignated,
          };
          setUserProfile(fallbackProfile);
        }
      } else {
        const cached = localStorage.getItem(LOCAL_SELLER_KEY);
        if (cached) {
          try {
            const parsed = JSON.parse(cached) as UserProfile;
            if (
              parsed &&
              (parsed.staffCode ||
                parsed.uid?.startsWith('staff-') ||
                parsed.uid?.startsWith('seller-') ||
                parsed.uid?.startsWith('quick-'))
            ) {
              setUserProfile({ ...parsed, isDesignatedAdmin: false });
            } else {
              setUserProfile(null);
              localStorage.removeItem(LOCAL_SELLER_KEY);
            }
          } catch {
            setUserProfile(null);
          }
        } else {
          setUserProfile(null);
        }
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Only verified Firebase sessions with a designated email count as designated active admin
  const isDesignatedActiveAdmin = useMemo(() => {
    return isDesignatedAdminEmail(currentUser?.email) && !userProfile?.staffCode && !userProfile?.uid?.startsWith('seller-');
  }, [currentUser?.email, userProfile?.staffCode, userProfile?.uid]);

  // Super Admins & Designated Admins (or Staff explicitly granted 'admin' role by admin) can view buy price & profit
  const canViewBuyPrice = useMemo(() => {
    return (
      isDesignatedActiveAdmin ||
      userProfile?.role === 'super_admin' ||
      userProfile?.role === 'admin'
    );
  }, [isDesignatedActiveAdmin, userProfile?.role]);

  // Only Super Admins / Designated Admins can create or manage staff IDs or reset system data
  const canManageStaff = useMemo(() => {
    return isDesignatedActiveAdmin || userProfile?.role === 'super_admin';
  }, [isDesignatedActiveAdmin, userProfile?.role]);

  const isSuperAdmin = useMemo(() => {
    return isDesignatedActiveAdmin || userProfile?.role === 'super_admin';
  }, [isDesignatedActiveAdmin, userProfile?.role]);

  const isAdminOrSuperAdmin = useMemo(() => {
    return (
      isDesignatedActiveAdmin ||
      userProfile?.role === 'super_admin' ||
      userProfile?.role === 'admin'
    );
  }, [isDesignatedActiveAdmin, userProfile?.role]);

  const isPOSAuthorized = useMemo(() => {
    if (loading) return false;
    return !!(currentUser || userProfile?.uid);
  }, [loading, currentUser, userProfile]);

  // Create Staff Account (hashes PIN with salted SHA-256; never saves plaintext PIN)
  const createStaffAccount = async (data: {
    staffCode: string;
    name: string;
    pin: string;
    role: 'admin' | 'cashier' | 'seller';
    phone?: string;
  }) => {
    if (!canManageStaff || !currentUser) {
      throw new Error(
        'নিরাপত্তা সতর্কবার্তা: শুধুমাত্র অনুমোদিত সুপার এডমিন গুগল/ইমেইলে লগইন অবস্থায় স্টাফ অ্যাকাউন্ট তৈরি করতে পারবেন।'
      );
    }

    const codeClean = data.staffCode.trim().toUpperCase();
    const nameClean = data.name.trim();
    const pinClean = data.pin.trim();

    if (!codeClean) throw new Error('অনুগ্রহ করে স্টাফ কোড বা আইডি দিন (যেমন: NBP-01)');
    if (!nameClean) throw new Error('স্টাফের পুরো নাম প্রদান করুন');
    if (!pinClean || pinClean.length < 3) throw new Error('কমপক্ষে ৩ বা ৪ ডিজিটের পিন কোড দিন');

    const exists = staffAccounts.some((s) => s.staffCode.toUpperCase() === codeClean);
    if (exists) {
      throw new Error(`স্টাফ কোড "${codeClean}" ইতিমধ্যে অন্য স্টাফের জন্য ব্যবহৃত হচ্ছে। নতুন কোড দিন।`);
    }

    const salt = generatePinSalt();
    const pinHash = await hashStaffPin(pinClean, salt);

    const currentAdminEmail = currentUser.email || userProfile?.email || 'admin';
    const staffId = 'staff_' + Date.now();
    const newStaff: StaffAccount = {
      id: staffId,
      staffCode: codeClean,
      name: nameClean,
      pinHash,
      pinSalt: salt,
      role: data.role || 'cashier',
      phone: data.phone?.trim() || '',
      status: 'active',
      createdByEmail: currentAdminEmail,
      createdAt: new Date().toISOString(),
    };

    await setDoc(doc(db, 'staff_accounts', staffId), newStaff);
  };

  // Delete Staff Account
  const deleteStaffAccount = async (id: string) => {
    if (!canManageStaff || !currentUser) {
      throw new Error('শুধুমাত্র অনুমোদিত সুপার এডমিন স্টাফ আইডি ডিলিট করতে পারবেন!');
    }
    await deleteDoc(doc(db, 'staff_accounts', id));
  };

  // Update Staff Account (e.g. status active/suspended)
  const updateStaffAccount = async (id: string, updates: Partial<StaffAccount>) => {
    if (!canManageStaff || !currentUser) {
      throw new Error('শুধুমাত্র অনুমোদিত সুপার এডমিন স্টাফ তথ্য আপডেট করতে পারবেন!');
    }
    await setDoc(doc(db, 'staff_accounts', id), updates, { merge: true });
  };

  // Login with Staff Code and PIN (keeps underlying terminal Firebase Auth intact; preserves assigned role)
  const loginWithStaffCode = async (staffCode: string, pin: string) => {
    const codeClean = staffCode.trim().toUpperCase();
    const pinClean = pin.trim();

    if (!codeClean) throw new Error('স্টাফ কোড বা আইডি প্রদান করুন');
    if (!pinClean) throw new Error('পিন কোড প্রদান করুন');

    let matched = staffAccounts.find((s) => s.staffCode.toUpperCase() === codeClean);
    if ((!matched || (!matched.pinHash && !matched.pin)) && currentUser) {
      const snap = await getDocs(collection(db, 'staff_accounts'));
      snap.forEach((d) => {
        const data = d.data() as StaffAccount;
        if (data.staffCode && data.staffCode.toUpperCase() === codeClean) {
          matched = { ...data, id: d.id };
        }
      });
    }

    if (!matched) {
      throw new Error(
        currentUser
          ? `"${codeClean}" কোডের কোনো স্টাফ আইডি পাওয়া যায়নি!`
          : 'ক্লাউড স্টাফ যাচাই করতে প্রথমে টার্মিনালে এডমিনের গুগল বা ইমেইল অ্যাকাউন্ট দিয়ে একবার সাইন ইন করুন।'
      );
    }

    if (matched.status === 'suspended') {
      throw new Error('এই স্টাফ অ্যাকাউন্টটি বর্তমানে স্থগিত (Inactive/Suspended) রয়েছে। এডমিনের সাথে যোগাযোগ করুন।');
    }

    let pinValid = false;
    if (matched.pinHash && matched.pinSalt) {
      const computed = await hashStaffPin(pinClean, matched.pinSalt);
      pinValid = computed === matched.pinHash;
    } else if (matched.pin) {
      pinValid = matched.pin.trim() === pinClean;
      // One-time migration from legacy plaintext PIN to salted hash
      if (pinValid && currentUser) {
        try {
          const salt = generatePinSalt();
          const pinHash = await hashStaffPin(pinClean, salt);
          await setDoc(
            doc(db, 'staff_accounts', matched.id),
            { pinHash, pinSalt: salt, pin: deleteField() },
            { merge: true }
          );
        } catch {}
      }
    }

    if (!pinValid) {
      throw new Error('ভুল পিন কোড! অনুগ্রহ করে সঠিক পিন দিয়ে চেষ্টা করুন।');
    }

    // Update lastLoginAt if Firebase session is active
    if (currentUser) {
      try {
        await setDoc(
          doc(db, 'staff_accounts', matched.id),
          { lastLoginAt: new Date().toISOString() },
          { merge: true }
        );
      } catch (e) {
        console.warn('Error updating lastLoginAt:', e);
      }
    }

    const staffProfile: UserProfile = {
      uid: 'staff-' + matched.id,
      displayName: matched.name,
      email: matched.staffCode.toLowerCase() + '@smartshop.staff',
      staffCode: matched.staffCode,
      role: matched.role || 'cashier',
      isDesignatedAdmin: false,
      phoneNumber: matched.phone || null,
    };

    await persistProfile(staffProfile);
  };

  // Google Login
  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const res = await signInWithPopup(auth, provider);
      if (res.user) {
        const isDesignated = isDesignatedAdminEmail(res.user.email);
        const userDocRef = doc(db, 'users', res.user.uid);
        const snap = await getDoc(userDocRef);
        let userRole: 'super_admin' | 'admin' | 'cashier' | 'seller' = 'cashier';
        if (isDesignated) {
          userRole = 'super_admin';
        } else if (snap.exists()) {
          userRole = (snap.data().role as UserProfile['role']) || 'cashier';
        }

        const prof: UserProfile = {
          uid: res.user.uid,
          displayName: res.user.displayName || res.user.email?.split('@')[0] || 'বিক্রেতা',
          email: res.user.email,
          photoURL: res.user.photoURL,
          role: userRole,
          isDesignatedAdmin: isDesignated,
        };
        await persistProfile(prof, res.user);
      }
    } catch (err: any) {
      console.warn('Google popup error, attempting redirect fallback:', err);
      if (err.code === 'auth/popup-blocked' || err.code === 'auth/cancelled-popup-request') {
        await signInWithRedirect(auth, provider);
      } else {
        throw err;
      }
    }
  };

  // Email & Password login
  const loginWithEmail = async (email: string, pass: string) => {
    const res = await signInWithEmailAndPassword(auth, email, pass);
    if (res.user) {
      const isDesignated = isDesignatedAdminEmail(res.user.email);
      const userDocRef = doc(db, 'users', res.user.uid);
      const snap = await getDoc(userDocRef);
      let userRole: 'super_admin' | 'admin' | 'cashier' | 'seller' = isDesignated ? 'super_admin' : 'cashier';
      let name = res.user.displayName || email.split('@')[0] || 'বিক্রেতা';
      if (snap.exists()) {
        const data = snap.data();
        if (isDesignated) {
          userRole = 'super_admin';
        } else if (data.role) {
          userRole = data.role;
        }
        if (data.displayName) name = data.displayName;
      }

      const prof: UserProfile = {
        uid: res.user.uid,
        displayName: name,
        email: res.user.email,
        photoURL: res.user.photoURL,
        role: userRole,
        isDesignatedAdmin: isDesignated,
      };
      await persistProfile(prof, res.user);
    }
  };

  // Register with email via isolated secondary Firebase App so Super Admin session is preserved
  const registerWithEmail = async (
    name: string,
    email: string,
    pass: string,
    role: 'super_admin' | 'admin' | 'cashier' | 'seller' = 'cashier'
  ) => {
    if (!isSuperAdmin || !currentUser) {
      throw new Error('শুধুমাত্র সুপার এডমিন নতুন অ্যাকাউন্ট তৈরি করতে পারেন!');
    }

    const secondaryApp = initializeApp(firebaseConfig, `staff-register-${Date.now()}`);
    const secondaryAuth = getAuth(secondaryApp);
    try {
      const res = await createUserWithEmailAndPassword(secondaryAuth, email, pass);
      if (res.user) {
        await updateProfile(res.user, { displayName: name });
        const isDesignated = isDesignatedAdminEmail(email);
        const finalRole = isDesignated ? 'super_admin' : role === 'super_admin' ? 'admin' : role;
        await setDoc(
          doc(db, 'users', res.user.uid),
          {
            uid: res.user.uid,
            displayName: name,
            email: res.user.email,
            photoURL: res.user.photoURL || null,
            role: finalRole,
            isDesignatedAdmin: isDesignated,
            createdAt: new Date().toISOString(),
            createdBy: currentUser.email || currentUser.uid,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }
    } finally {
      try {
        await fbSignOut(secondaryAuth);
      } catch {}
      try {
        await deleteApp(secondaryApp);
      } catch {}
    }
  };

  // Fast Cashier Shift / Direct seller profile (strictly non-admin cashier)
  const quickCashierLogin = async (
    name: string,
    _role: 'cashier' | 'seller' | 'admin' | 'super_admin' = 'cashier'
  ) => {
    const cleanName = name.trim() || 'ক্যাশিয়ার';
    const profileId = 'seller-' + Date.now();
    const prof: UserProfile = {
      uid: profileId,
      displayName: cleanName,
      email: null,
      photoURL: null,
      role: 'cashier',
      isDesignatedAdmin: false,
    };
    await persistProfile(prof);
  };

  // Update seller display name on the fly
  const updateCurrentSellerName = async (newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (currentUser && userProfile?.uid === currentUser.uid) {
      try {
        await updateProfile(currentUser, { displayName: trimmed });
      } catch (e) {
        console.warn('Could not update Firebase user profile:', e);
      }
    }
    const updated: UserProfile = {
      ...(userProfile || { uid: 'seller-' + Date.now(), email: null, role: 'cashier' }),
      displayName: trimmed,
    };
    await persistProfile(updated);
  };

  // Logout
  const logout = async () => {
    try {
      await fbSignOut(auth);
    } catch (e) {
      console.warn('Signout error:', e);
    }
    setUserProfile(null);
    localStorage.removeItem(LOCAL_SELLER_KEY);
  };

  const sellerName = useMemo(() => {
    if (userProfile?.displayName) return userProfile.displayName;
    if (currentUser?.displayName) return currentUser.displayName;
    if (currentUser?.email) return currentUser.email.split('@')[0];
    return 'সাধারণ বিক্রেতা';
  }, [userProfile, currentUser]);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading,
        isSuperAdmin,
        isAdminOrSuperAdmin,
        isPOSAuthorized,
        canViewBuyPrice,
        canManageStaff,
        staffAccounts,
        loadingStaff,
        createStaffAccount,
        deleteStaffAccount,
        updateStaffAccount,
        loginWithStaffCode,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        quickCashierLogin,
        updateCurrentSellerName,
        logout,
        sellerName,
        hasAnySuperAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
