import React, { useState, useEffect, useRef } from 'react';
import { FaSignOutAlt, FaFilePdf, FaLock, FaCalendarAlt, FaDog, FaPlus, FaEdit, FaTrash, FaInfoCircle, FaChartBar, FaFilter, FaCopy, FaTimes, FaClock } from 'react-icons/fa';
import html2pdf from 'html2pdf.js';
import dogLogo from '../assets/images/logos/Logo.png';
import {
  getDogs as fetchDogs,
  saveDog as saveDogToDb,
  deleteDog as deleteDogFromDb,
  getBoardingRecords as fetchBoardingRecords,
  saveBoardingRecord as saveBoardingRecordToDb,
  deleteBoardingRecord as deleteBoardingRecordFromDb,
  getPlanningHistory as fetchPlanningHistory,
  savePlanningData as savePlanningDataToDb,
  getPlanningForDate,
  getBoxSettings as fetchBoxSettings,
  saveBoxSettings as saveBoxSettingsToDb,
  getApplications,
  updateApplication,
  findMatchingDogs,
  getMeetings,
  saveMeeting,
  updateMeeting,
  deleteMeeting,
  getEmployees,
  saveEmployee,
  deleteEmployee,
  getStaffSchedules,
  saveStaffSchedule,
  saveStaffSchedulesBulk,
  deleteStaffSchedule,
  getStaffAbsences,
  saveStaffAbsence,
  updateAbsenceStatus,
  validAbsenceDates,
  deleteApplication,
  type BoxSettings,
  type Application,
  type Meeting,
  type Employee,
  type StaffSchedule,
  type StaffAbsence,
  getDogCustomers,
  saveCustomer,
  setCustomerDogs,
  inviteCustomer,
  type Customer,
} from '../lib/database';
import { PRICES, VAT_RATE } from '../lib/prices';
import { estimateBoarding } from '../lib/billingMath';
import { CURRENT_VISIT_ADDRESS } from '../lib/facility';
import { signIn, signOut, getCurrentUser, onAuthStateChange, setPassword as setUserPassword, type AuthUser } from '../lib/auth';
import { supabase } from '../lib/supabase';
import CustomersTab from './admin/CustomersTab';
import BookingRequestsTab from './admin/BookingRequestsTab';
import MessagesAdminTab from './admin/MessagesAdminTab';
import StatsTab from './admin/StatsTab';
import TodayAttendanceTab from './admin/TodayAttendanceTab';
import EconomyTab from './admin/EconomyTab';
import ClosuresAdminTab from './admin/ClosuresAdminTab';
import CapacityTab from './admin/CapacityTab';
import BoardingGoogleCalendar from './admin/BoardingGoogleCalendar';
import DaycareWeekTab from './admin/DaycareWeekTab';
import StaffSchedulingTab from './admin/scheduling/StaffSchedulingTab';
import OwnerInput from './admin/OwnerInput';
import { useAdminBadges, webRequestSection, type RequestSection } from './admin/useAdminBadges';
import { sendNotification } from '../lib/notifications';
import { todayLocalIso } from '../lib/localDate';
import { assignPlanningDog, copyPlanningAssignments, formatPlanningDate, planningWeekDates, planningWeekNumber, shiftPlanningDate } from '../lib/planning';

interface ContractData {
  // Common fields
  customerName: string;
  customerAddress: string;
  customerCity: string;
  personalNumber: string;
  customerPhone: string;
  customerEmail: string;
  dogName: string;
  dogBreed: string;
  dogAge: string;
  chipNumber: string;
  dogGender: string;
  dogBirthDate: string;
  dogInsuranceCompany: string;
  dogInsuranceNumber: string;
  startDate: string;
  endDate: string;
  price: string;
  // Specific fields for different contract types
  contractType: 'daycare' | 'boarding' | 'socialWalk' | 'partTime' | 'singleDay';
  daysPerWeek?: string; // For part-time contracts
  fixedDaycareDraft?: boolean;
  omitDraftMark?: boolean;
  useExistingProvider?: boolean;
  providerName?: string;
  providerRegistration?: string;
  providerVisitAddress?: string;
  providerSigner?: string;
  onboardingStart?: string;
  onboardingFee?: string;
}

interface Dog {
  id: string;
  name: string;
  breed: string;
  age: string;
  owner: string;
  phone: string;
  email?: string; // Optional email field for matching
  notes?: string;
  type?: 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding';
  isActive?: boolean; // Whether the dog is active (default: true)
  // Contract fields
  ownerAddress?: string;
  ownerCity?: string;
  ownerPersonalNumber?: string;
  chipNumber?: string;
  gender?: string;
  birthDate?: string;
  insuranceCompany?: string;
  insuranceNumber?: string;
}

interface BoardingRecord {
  id: string;
  dogId: string;
  dogName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string; // When the record was created
  isArchived?: boolean; // For historical records
}

interface Cage {
  id: string;
  name: string;
  type: 'cage' | 'free-area';
  dogs?: string[]; // array of dog ids
}

interface PlanningData {
  id: string;
  date: string; // YYYY-MM-DD
  cages: Cage[];
  createdAt: string;
}

interface StatisticsFilter {
  period: 'all' | 'month' | 'year';
  year?: number;
  month?: number;
  includeActive: boolean;
  includeInactive: boolean;
  includeBoarding: boolean;
  includeSingleDays: boolean;
}

interface DogStatistics {
  totalDogs: number;
  totalIncome: number;
  totalIncomeWithVAT: number;
  totalIncomeWithoutVAT: number;
  incomeByType: {
    fulltime: number;
    parttime3: number;
    parttime2: number;
    singleDay: number;
    boarding: number;
  };
  incomeByCategory: {
    daycare: number;
    boarding: number;
    singleDays: number;
  };
}

type AdminView = 'dashboard' | 'contracts' | 'planning-staffanstorp' | 'dogs' | 'boarding-staffanstorp' | 'calendar-staffanstorp' | 'statistics' | 'settings' | 'applications' | 'meetings' | 'staff-schedules' | 'staff-absences' | 'staff-hours' | 'my-schedule' | 'my-absences' | 'customers' | 'booking-requests' | 'other-requests' | 'admin-messages' | 'customer-stats' | 'today' | 'economy' | 'staffanstorp-hub' | 'closures' | 'capacity';
type StaffanstorpSubTab = 'planning' | 'daycare-week' | 'calendar' | 'boarding' | 'google-boarding';

type UserRole = 'admin' | 'employee' | 'platschef';

const AdminPage: React.FC = () => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<UserRole>('admin');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // If the user landed on /admin with an invite/recovery hash (because the
  // Supabase Site URL still points here), bounce them to the dedicated
  // AcceptInvitePage which knows how to claim customer + staff invites.
  // Doing this in module body (before the rest of the hooks run) means the
  // admin password-setting UI is never even rendered for invite flows.
  if (typeof window !== 'undefined') {
    const hash = window.location.hash || window.__initialHash || '';
    if (hash) {
      const hashParams = new URLSearchParams(hash.substring(1));
      const type = hashParams.get('type');
      const accessToken = hashParams.get('access_token');
      if ((type === 'invite' || type === 'recovery') && accessToken) {
        window.location.replace(`/login/accept-invite${hash}`);
      }
    }
  }
  const [isSettingPassword, _setIsSettingPassword] = useState(false);
  void _setIsSettingPassword;
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isSettingPasswordLoading, setIsSettingPasswordLoading] = useState(false);

  const [currentView, setCurrentView] = useState<AdminView>('dashboard');
  const [staffanstorpSubTab, setStaffanstorpSubTab] = useState<StaffanstorpSubTab>('planning');
  const [badgeRefresh, setBadgeRefresh] = useState(0);
  const badges = useAdminBadges(isLoggedIn, { overview: true, manager: userRole !== 'employee', refreshKey: `${currentView}:${badgeRefresh}` });
  const [contracts] = useState<ContractData[]>([]);
  const [dogs, setDogs] = useState<Dog[]>([]);
  const [dogsStatus, setDogsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dogsRetry, setDogsRetry] = useState(0);
  const [editingDog, setEditingDog] = useState<Dog | null>(null);
  const [isDogModalOpen, setIsDogModalOpen] = useState(false);
  const [boardingRecords, setBoardingRecords] = useState<BoardingRecord[]>([]);
  const [isBoardingModalOpen, setIsBoardingModalOpen] = useState(false);
  const [selectedDogForBoarding, setSelectedDogForBoarding] = useState<string>('');
  const [boardingForm, setBoardingForm] = useState({
    startDate: '',
    endDate: '',
    notes: ''
  });
  const [editingBoardingRecord, setEditingBoardingRecord] = useState<BoardingRecord | null>(null);
  const [boardingFilter, setBoardingFilter] = useState<'all' | 'current' | 'archived' | 'future' | 'ongoing'>('all');
  const [boardingYearFilter, setBoardingYearFilter] = useState<string>(new Date().getFullYear().toString());
  const [dogForm, setDogForm] = useState({
    name: '',
    breed: '',
    age: '',
    owner: '',
    phone: '',
    email: '',
    notes: '',
    type: '' as 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding' | '',
    isActive: true,
    // Contract fields
    ownerAddress: '',
    ownerCity: '',
    ownerPersonalNumber: '',
    chipNumber: '',
    gender: '',
    birthDate: '',
    insuranceCompany: '',
    insuranceNumber: '',
    ownerCustomerId: null as string | null,
  });
  const [planningStaffanstorp, setPlanningStaffanstorp] = useState<Cage[]>([]);
  const [planningHistory, setPlanningHistory] = useState<PlanningData[]>([]);
  const [currentPlanningDate, setCurrentPlanningDate] = useState(todayLocalIso);
  const [loadedPlanningDate, setLoadedPlanningDate] = useState<string | null>(null);
  const [planningLoadError, setPlanningLoadError] = useState('');
  const [planningReload, setPlanningReload] = useState(0);
  const [planningSaveMessage, setPlanningSaveMessage] = useState('');
  const [planningSaving, setPlanningSaving] = useState(false);
  const planningBusy = useRef(false);
  const activePlanningDate = useRef(currentPlanningDate);
  useEffect(() => { activePlanningDate.current = currentPlanningDate; }, [currentPlanningDate]);
  const planningReady = loadedPlanningDate === currentPlanningDate && !planningLoadError;
  // Search state for dog categories in planning
  const [planningSearch, setPlanningSearch] = useState<Record<string, string>>({});
  // Collapsed dog categories in planning
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  // Search state for dog selection in boarding form
  const [boardingDogSearch, setBoardingDogSearch] = useState<string>('');
  const [selectedDogForContract, setSelectedDogForContract] = useState<string>('');
  const [contractDogSearch, setContractDogSearch] = useState<string>('');
  const [isContractDogDropdownOpen, setIsContractDogDropdownOpen] = useState<boolean>(false);
  // Boarding dog dropdown state
  const [isBoardingDogDropdownOpen, setIsBoardingDogDropdownOpen] = useState<boolean>(false);
  // Search state for dogs tab
  const [dogsTabSearch, setDogsTabSearch] = useState<string>('');
  const [dogsTypeFilter, setDogsTypeFilter] = useState<'all' | 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding'>('all');
  const [dogsActiveFilter, setDogsActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [statisticsFilter, setStatisticsFilter] = useState<StatisticsFilter>({
    period: 'month', // Default to current month
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    includeActive: true,
    includeInactive: false,
    includeBoarding: true,
    includeSingleDays: true
  });

  // Box settings state
  const [boxSettings, setBoxSettings] = useState<BoxSettings>({
    cages: Array.from({ length: 8 }, (_, i) => ({ name: `Bur ${i + 1}` })),
    freeAreas: Array.from({ length: 2 }, (_, i) => ({ name: `Fri yta ${i + 1}` })),
  });

  // Applications state
  const [applications, setApplications] = useState<Application[]>([]);
  const [applicationsLoadError, setApplicationsLoadError] = useState(false);
  const [applicationsLoading, setApplicationsLoading] = useState(true);
  const [applicationsFilter, setApplicationsFilter] = useState<'all' | 'new' | 'reviewed' | 'approved' | 'rejected' | 'matched' | 'added'>('all');
  const [selectedApplication, setSelectedApplication] = useState<Application | null>(null);
  const [applicationMatchingDogs, setApplicationMatchingDogs] = useState<Dog[]>([]);
  const [rejectModalApp, setRejectModalApp] = useState<Application | null>(null);
  const [rejectionDraft, setRejectionDraft] = useState('');
  const [rejectingNow, setRejectingNow] = useState(false);
  const [historyVisible, setHistoryVisible] = useState(10);

  // Convert-application-to-customer modal state
  const [convertingApp, setConvertingApp] = useState<Application | null>(null);
  const [convertForm, setConvertForm] = useState({
    // Customer fields
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    customer_address: '',
    customer_city: '',
    customer_personal_number: '',
    // Dog fields
    dog_name: '',
    dog_breed: '',
    dog_age: '',
    dog_gender: '',
    dog_height: '',
    dog_chip_number: '',
    is_neutered: '',
    dog_socialization: '',
    problem_behaviors: '',
    allergies: '',
  });
  const [converting, setConverting] = useState(false);
  const [sendInvite, setSendInvite] = useState(false);
  const [conversionFeedback, setConversionFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const conversionInFlight = useRef(false);
  const convertedInThisSession = useRef(new Set<string>());

  // Meetings state
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  const [meetingForm, setMeetingForm] = useState({
    name: '',
    dogName: '',
    phone: '',
    email: '',
    date: '',
    time: '',
  });

  // Load box settings from database on mount
  useEffect(() => {
    const loadBoxSettings = async () => {
      try {
        const settings = await fetchBoxSettings();
        setBoxSettings(settings);
      } catch (error) {
        console.error('Error loading box settings:', error);
        // Keep default settings
      }
    };
    loadBoxSettings();
  }, []);

  // Load employees from database on mount
  useEffect(() => {
    const loadEmployees = async () => {
      try {
        const loadedEmployees = await getEmployees();
        setEmployees(loadedEmployees);
      } catch (error) {
        console.error('Error loading employees:', error);
      }
    };
    loadEmployees();
  }, []);

  // Save box settings to database and state
  const saveBoxSettings = async (settings: BoxSettings) => {
    setBoxSettings(settings);
    try {
      await saveBoxSettingsToDb(settings);
    } catch (error) {
      console.error('Error saving box settings:', error);
      // Settings still saved to localStorage by saveBoxSettingsToDb
    }
  };

  // Settings view state
  const [editingBoxIndex, setEditingBoxIndex] = useState<{ type: 'cage' | 'free-area'; index: number } | null>(null);
  const [editingBoxName, setEditingBoxName] = useState('');
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);
  const [copyIncludeBoarding, setCopyIncludeBoarding] = useState(true);
  const [customCopyDate, setCustomCopyDate] = useState('');

  // Employee management state
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [employeeForm, setEmployeeForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'employee' as 'admin' | 'employee' | 'platschef',
    position: '',
    hire_date: '',
    notes: '',
    password: '', // Only used when creating new employee (admin only)
  });
  const [employeeError, setEmployeeError] = useState('');
  const [isSavingEmployee, setIsSavingEmployee] = useState(false);

  // Staff scheduling state
  const [staffSchedules, setStaffSchedules] = useState<StaffSchedule[]>([]);
  const [staffAbsences, setStaffAbsences] = useState<StaffAbsence[]>([]);
  const [isAbsenceModalOpen, setIsAbsenceModalOpen] = useState(false);
  const [absenceForm, setAbsenceForm] = useState({
    start_date: '',
    end_date: '',
    type: 'sick' as 'sick' | 'vacation' | 'personal' | 'other',
    reason: '',
  });
  const [absenceError, setAbsenceError] = useState('');
  const [isSavingAbsence, setIsSavingAbsence] = useState(false);
  const [hoursViewMonth, setHoursViewMonth] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM format
  const [absenceSaved, setAbsenceSaved] = useState('');
  const [absenceRead, setAbsenceRead] = useState<'loading' | 'ready' | 'error'>('loading');
  const [absenceReload, setAbsenceReload] = useState(0);
  const [absenceDecisionError, setAbsenceDecisionError] = useState('');
  const [busyAbsenceRows, setBusyAbsenceRows] = useState<string[]>([]);
  // Keep retry identity in this session only, never store the reason on disk.
  const absenceDraft = useRef<{ fingerprint: string; id: string } | null>(null);
  const absenceSubmit = useRef<symbol | null>(null);
  const absenceActions = useRef(new Map<string, symbol>());
  const absenceAccount = currentUser?.id;

  useEffect(() => {
    absenceDraft.current = null;
    absenceSubmit.current = null;
    absenceActions.current.clear();
    setBusyAbsenceRows([]);
    setIsSavingAbsence(false);
    setIsAbsenceModalOpen(false);
    setAbsenceForm({ start_date: '', end_date: '', type: 'sick', reason: '' });
    setAbsenceError('');
    setAbsenceSaved('');
    setAbsenceDecisionError('');
    setStaffAbsences([]);
    setStaffSchedules([]);
  }, [absenceAccount, isLoggedIn, userRole]);

  useEffect(() => {
    if (!isLoggedIn || !absenceAccount || !userRole) return;
    let active = true;
    const employeeId = userRole === 'employee' ? absenceAccount : undefined;
    void getStaffSchedules(employeeId).then(rows => {
      if (active) setStaffSchedules(rows);
    }).catch(() => { if (active) setStaffSchedules([]); });
    return () => { active = false; };
  }, [absenceAccount, isLoggedIn, userRole]);

  useEffect(() => {
    if (!isLoggedIn || !absenceAccount || !userRole) return;
    if (!(['staff-absences', 'staff-schedules', 'my-schedule', 'my-absences'] as AdminView[]).includes(currentView)) return;
    let active = true;
    setAbsenceRead('loading');
    void getStaffAbsences(userRole === 'employee' ? absenceAccount : undefined).then(rows => {
      if (active) { setStaffAbsences(rows); setAbsenceRead('ready'); }
    }).catch(() => {
      if (active) { setStaffAbsences([]); setAbsenceRead('error'); }
    });
    return () => { active = false; };
  }, [absenceAccount, isLoggedIn, userRole, currentView, absenceReload]);


  const [draggedDog, setDraggedDog] = useState<Dog | null>(null);
  const [linkedCustomers, setLinkedCustomers] = useState<Customer[]>([]);

  // Function to create initial cages based on box settings
  const createInitialCages = () => {
    const settings = boxSettings;

    return [
      ...settings.cages.map((cage, i) => ({
        id: `cage-${i + 1}`,
        name: cage.name,
        type: 'cage' as const,
        dogs: []
      })),
      ...settings.freeAreas.map((area, i) => ({
        id: `free-${i + 1}`,
        name: area.name,
        type: 'free-area' as const,
        dogs: []
      }))
    ];
  };

  const planningViewOpen = currentView === 'planning-staffanstorp' ||
    (currentView === 'staffanstorp-hub' && staffanstorpSubTab === 'planning');
  useEffect(() => {
    if (!planningViewOpen) return;
    let cancelled = false;
    setLoadedPlanningDate(null);
    setPlanningLoadError('');
    setPlanningSaveMessage('');
    getPlanningForDate(currentPlanningDate).then(data => {
      if (cancelled) return;
      setPlanningStaffanstorp(data?.cages ?? createInitialCages());
      setLoadedPlanningDate(currentPlanningDate);
    }).catch(() => {
      if (!cancelled) setPlanningLoadError('Kunde inte läsa planeringen för valt datum.');
    });
    return () => { cancelled = true; };
    // createInitialCages reads boxSettings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPlanningDate, planningViewOpen, boxSettings, planningReload]);
  const [contractData, setContractData] = useState<ContractData>({
    customerName: '',
    customerAddress: '',
    customerCity: '',
    personalNumber: '',
    customerPhone: '',
    customerEmail: '',
    dogName: '',
    dogBreed: '',
    dogAge: '',
    chipNumber: '',
    dogGender: '',
    dogBirthDate: '',
    dogInsuranceCompany: '',
    dogInsuranceNumber: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 6 * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // 6 months from now
    price: '',
    contractType: 'daycare',
    daysPerWeek: ''
  });

  // Check if user is already logged in from Supabase session
  useEffect(() => {
    // Temporary: Auto-login for local development (only if Supabase is not configured)
    const isDevelopment = window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.includes('localhost');

    // Check if Supabase is configured
    const isSupabaseConfigured = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

    let authSubscription: { unsubscribe: () => void } | null = null;

    if (isDevelopment && !isSupabaseConfigured) {
      // Fallback for local development without Supabase
      setIsLoggedIn(true);
      setUserRole('admin');
      return; // No cleanup needed
    }

    if (!isSupabaseConfigured) {
      return; // No Supabase configured, no cleanup needed
    }

    // Check auth state
    const checkAuth = async () => {
      try {
        const user = await getCurrentUser();
        if (user) {
          setIsLoggedIn(true);
          setCurrentUser(user);
          setUserRole(user.role);
        } else {
          setIsLoggedIn(false);
          setCurrentUser(null);
        }
      } catch (err) {
        console.error('Error checking auth:', err);
        setIsLoggedIn(false);
        setCurrentUser(null);
      }
    };

    checkAuth();

    // Listen to auth state changes
    const authStateResult = onAuthStateChange((user) => {
      if (user) {
        setIsLoggedIn(true);
        setCurrentUser(user);
        setUserRole(user.role);
      } else {
        setIsLoggedIn(false);
        setCurrentUser(null);
      }
    });

    if (authStateResult.data?.subscription) {
      authSubscription = authStateResult.data.subscription;
    }


    // Cleanup function
    return () => {
      if (authSubscription) {
        authSubscription.unsubscribe();
      }
    };
  }, []);

  // Invite/recovery hash handling moved to the redirect at the top of the
  // component so /admin never renders the password-setting UI on invite links.

  // Set meta robots tag to prevent indexing of admin pages
  useEffect(() => {
    // Find or create robots meta tag
    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement;

    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }

    // Set to noindex, nofollow for admin pages
    robotsMeta.content = 'noindex, nofollow, noarchive, nosnippet';

    // Also update googlebot and bingbot
    let googlebotMeta = document.querySelector('meta[name="googlebot"]') as HTMLMetaElement;
    if (!googlebotMeta) {
      googlebotMeta = document.createElement('meta');
      googlebotMeta.name = 'googlebot';
      document.head.appendChild(googlebotMeta);
    }
    googlebotMeta.content = 'noindex, nofollow';

    let bingbotMeta = document.querySelector('meta[name="bingbot"]') as HTMLMetaElement;
    if (!bingbotMeta) {
      bingbotMeta = document.createElement('meta');
      bingbotMeta.name = 'bingbot';
      document.head.appendChild(bingbotMeta);
    }
    bingbotMeta.content = 'noindex, nofollow';

    // Update page title
    document.title = 'Admin - Clever Dog';
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    // Check if Supabase is configured
    const isSupabaseConfigured = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

    // Temporary: Auto-login for local development (only if Supabase is not configured)
    const isDevelopment = window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.includes('localhost');

    if (isDevelopment && !isSupabaseConfigured) {
      // Fallback for local development without Supabase
      let devRole: UserRole = 'admin';
      if (email.toLowerCase().includes('employee') || email.toLowerCase().includes('anstalld')) {
        devRole = 'employee';
      } else if (email.toLowerCase().includes('platschef') || email.toLowerCase().includes('location')) {
        devRole = 'platschef';
      }
      setEmail(''); // Clear email
      setPassword(''); // Clear password
      setUserRole(devRole);
      setIsLoading(false);
      // Set isLoggedIn last to trigger re-render
      setIsLoggedIn(true);
      return;
    }

    if (!isSupabaseConfigured) {
      setError('Autentisering är inte konfigurerad. Kontakta administratören.');
      setIsLoading(false);
      return;
    }

    // Use Supabase Auth
    try {
      const result = await signIn(email, password);

      if (result.success && result.user) {
        // Update all state in sequence to ensure proper re-render
        setCurrentUser(result.user);
        setUserRole(result.user.role);
        setEmail(''); // Clear email
        setPassword(''); // Clear password
        // Set isLoggedIn last to trigger the conditional render
        setIsLoggedIn(true);
      } else {
        setError(result.error || 'Ogiltigt e-postadress eller lösenord');
      }
    } catch (err) {
      console.error('Login error:', err);
      setError('Något gick fel. Försök igen.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      setIsLoggedIn(false);
      setUserRole('admin');
      setCurrentUser(null);
      setEmail('');
      setPassword('');
    } catch (err) {
      console.error('Logout error:', err);
      // Still clear local state even if logout fails
      setIsLoggedIn(false);
      setUserRole('admin');
      setCurrentUser(null);
      setEmail('');
      setPassword('');
    }
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setIsSettingPasswordLoading(true);

    if (newPassword.length < 8) {
      setPasswordError('Lösenordet måste vara minst 8 tecken långt');
      setIsSettingPasswordLoading(false);
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Lösenorden matchar inte');
      setIsSettingPasswordLoading(false);
      return;
    }

    try {
      const result = await setUserPassword(newPassword);

      if (result.success && result.user) {
        // Clear cleanup
        window.location.hash = '';
        if (typeof window !== 'undefined') {
          window.__initialHash = '';
        }

        // Force a hard navigation to the clean URL to ensure all Supabase/Auth state is reset
        // and we start fresh with the new session
        window.location.href = window.location.origin + window.location.pathname;
        return;
      } else {
        setPasswordError(result.error || 'Kunde inte sätta lösenord');
      }
    } catch (err) {
      console.error('Set password error:', err);
      setPasswordError('Ett fel uppstod. Försök igen.');
    } finally {
      setIsSettingPasswordLoading(false);
    }
  };

  // Staff scheduling functions
  const handleSaveSchedule = async (payload: Omit<StaffSchedule, 'created_at' | 'updated_at'>): Promise<void> => {
    const saved = await saveStaffSchedule(payload);
    setStaffSchedules(prev => {
      const existing = prev.find(s => s.id === saved.id);
      return existing
        ? prev.map(s => (s.id === saved.id ? saved : s))
        : [...prev, saved];
    });
  };

  const handleDeleteSchedule = async (id: string): Promise<void> => {
    await deleteStaffSchedule(id);
    setStaffSchedules(prev => prev.filter(s => s.id !== id));
  };

  const handleBulkSaveSchedules = async (
    rows: Omit<StaffSchedule, 'id' | 'created_at' | 'updated_at'>[],
    deleteIds: string[],
  ): Promise<void> => {
    for (const id of deleteIds) {
      await deleteStaffSchedule(id);
    }
    const inserted = await saveStaffSchedulesBulk(rows);
    setStaffSchedules(prev => {
      const without = deleteIds.length > 0
        ? prev.filter(s => !deleteIds.includes(s.id))
        : prev;
      return [...without, ...inserted];
    });
  };

  const openAbsenceModal = () => {
    if (absenceSubmit.current) return;
    setAbsenceSaved('');
    setIsAbsenceModalOpen(true);
  };

  const closeAbsenceModal = () => {
    if (absenceSubmit.current) return;
    setIsAbsenceModalOpen(false);
    if (!absenceDraft.current) {
      setAbsenceForm({ start_date: '', end_date: '', type: 'sick', reason: '' });
      setAbsenceError('');
    }
  };

  const handleSaveAbsence = async () => {
    if (absenceSubmit.current) return;
    const { start_date, end_date, type, reason } = absenceForm;
    if (!validAbsenceDates(start_date, end_date)) {
      setAbsenceError('Ange giltiga datum. Slutdatum får inte ligga före startdatum.');
      return;
    }
    if (!absenceAccount || !supabase) {
      setAbsenceError('Frånvaron kan inte skickas utan en ansluten inloggning.');
      return;
    }
    const pending = { employee_id: absenceAccount, start_date, end_date, type, reason: reason.trim() || undefined, status: 'pending' as const };
    const fingerprint = JSON.stringify(pending);
    const operation = Symbol();
    absenceSubmit.current = operation;
    setAbsenceError('');
    setIsSavingAbsence(true);
    try {
      if (!absenceDraft.current || absenceDraft.current.fingerprint !== fingerprint) {
        absenceDraft.current = { fingerprint, id: crypto.randomUUID() };
      }
      const id = absenceDraft.current.id;
      const saved = await saveStaffAbsence({ ...pending, id });
      if (absenceSubmit.current !== operation) return;
      if (saved.id !== id || saved.employee_id !== absenceAccount) throw new Error('Unconfirmed absence');
      setStaffAbsences(prev => [...prev.filter(row => row.id !== saved.id), saved]);
      absenceDraft.current = null;
      setIsAbsenceModalOpen(false);
      setAbsenceForm({ start_date: '', end_date: '', type: 'sick', reason: '' });
      setAbsenceSaved('Frånvaroanmälan är sparad.');
      setAbsenceReload(value => value + 1);
    } catch {
      if (absenceSubmit.current === operation) {
        setAbsenceError('Servern bekräftade inte att anmälan sparades. Försök igen med samma uppgifter.');
      }
    } finally {
      if (absenceSubmit.current === operation) {
        absenceSubmit.current = null;
        setIsSavingAbsence(false);
      }
    }
  };

  const handleAbsenceDecision = async (id: string, status: 'approved' | 'rejected') => {
    if (!absenceAccount || (userRole !== 'admin' && userRole !== 'platschef') || absenceActions.current.has(id)) return;
    const operation = Symbol();
    absenceActions.current.set(id, operation);
    setBusyAbsenceRows([...absenceActions.current.keys()]);
    setAbsenceDecisionError('');
    try {
      const updated = await updateAbsenceStatus(id, status, absenceAccount);
      if (absenceActions.current.get(id) !== operation) return;
      if (updated.id !== id || updated.status !== status) throw new Error('Unconfirmed decision');
      setStaffAbsences(prev => prev.map(row => row.id === id ? updated : row));
      setAbsenceReload(value => value + 1);
    } catch {
      if (absenceActions.current.get(id) === operation) setAbsenceDecisionError('Servern bekräftade inte beslutet. Hämta senaste listan innan du försöker igen.');
    } finally {
      if (absenceActions.current.get(id) === operation) {
        absenceActions.current.delete(id);
        setBusyAbsenceRows([...absenceActions.current.keys()]);
      }
    }
  };
  const handleApproveAbsence = (id: string) => handleAbsenceDecision(id, 'approved');
  const handleRejectAbsence = (id: string) => handleAbsenceDecision(id, 'rejected');

  // Employee management functions
  const openEmployeeModal = (employee?: Employee) => {
    if (employee) {
      setEditingEmployee(employee);
      setEmployeeForm({
        name: employee.name,
        email: employee.email || '',
        phone: employee.phone || '',
        role: (employee.role || 'employee') as 'admin' | 'employee' | 'platschef',
        position: employee.position || '',
        hire_date: employee.hire_date || '',
        notes: employee.notes || '',
        password: '', // Never show password when editing
      });
    } else {
      setEditingEmployee(null);
      setEmployeeForm({
        name: '',
        email: '',
        phone: '',
        role: 'employee',
        position: '',
        hire_date: '',
        notes: '',
        password: '',
      });
    }
    setEmployeeError('');
    setIsEmployeeModalOpen(true);
  };

  const handleSaveEmployee = async () => {
    setEmployeeError('');
    setIsSavingEmployee(true);

    try {
      // Validate required fields
      if (!employeeForm.name.trim() || !employeeForm.email.trim()) {
        setEmployeeError('Namn och e-postadress krävs');
        setIsSavingEmployee(false);
        return;
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(employeeForm.email)) {
        setEmployeeError('Ogiltig e-postadress');
        setIsSavingEmployee(false);
        return;
      }

      // Creating a new employee account — Netlify function handles both
      // direct-password creation and invite-by-email when password is empty.
      if (userRole === 'admin' && !editingEmployee && supabase) {
        // Get current session token
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          setEmployeeError('Du måste vara inloggad för att skapa användare');
          setIsSavingEmployee(false);
          return;
        }

        // Call Netlify Function to create user
        try {
          const response = await fetch('/.netlify/functions/create-staff-user', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              email: employeeForm.email,
              password: employeeForm.password || null,
              name: employeeForm.name,
              phone: employeeForm.phone || null,
              role: employeeForm.role,
            }),
          });

          let result;
          const responseText = await response.text();
          try {
            result = JSON.parse(responseText);
          } catch (parseError) {
            console.error('Failed to parse response:', responseText);
            setEmployeeError('Kunde inte skapa användare: Ogiltigt svar från servern');
            setIsSavingEmployee(false);
            return;
          }

          if (!response.ok) {
            console.error('Error response:', result);
            const errorMsg = result.error || `Kunde inte skapa användare (${response.status})`;
            const detailsMsg = result.details ? `\n\n${result.details}` : '';
            setEmployeeError(errorMsg + detailsMsg);
            setIsSavingEmployee(false);
            return;
          }

          // User created successfully, continue with saving employee record
          if (!result.user || !result.user.id) {
            setEmployeeError('Användare skapades men fick inget ID tillbaka');
            setIsSavingEmployee(false);
            return;
          }

          // User created successfully, now save employee record
          const savedEmployee = await saveEmployee({
            id: result.user.id,
            name: employeeForm.name,
            email: employeeForm.email,
            phone: employeeForm.phone || undefined,
            role: employeeForm.role,
            position: employeeForm.position || undefined,
            hire_date: employeeForm.hire_date || undefined,
            notes: employeeForm.notes || undefined,
            is_active: true,
          });

          setEmployees(prev => {
            const existing = prev.find(e => e.id === savedEmployee.id);
            if (existing) {
              return prev.map(e => e.id === savedEmployee.id ? savedEmployee : e);
            }
            return [...prev, savedEmployee];
          });

          setIsEmployeeModalOpen(false);
          setEmployeeForm({
            name: '',
            email: '',
            phone: '',
            role: 'employee',
            position: '',
            hire_date: '',
            notes: '',
            password: '',
          });
          setIsSavingEmployee(false);
          if (result.invited) {
            alert('Personalkontot skapades och mejltjänsten tog emot inbjudan. Kontrollera leveransen separat.');
          }
          return;
        } catch (fetchError: any) {
          console.error('Error calling create-staff-user function:', fetchError);
          setEmployeeError(fetchError.message || 'Kunde inte ansluta till servern. Kontrollera att Netlify-funktionen är konfigurerad.');
          setIsSavingEmployee(false);
          return;
        }
      }

      // If editing existing employee or linking to existing account (no password)
      if (editingEmployee) {
        // Update existing employee
        const updatedEmployee = await saveEmployee({
          id: editingEmployee.id,
          name: employeeForm.name,
          email: employeeForm.email,
          phone: employeeForm.phone || undefined,
          role: employeeForm.role,
          position: employeeForm.position || undefined,
          hire_date: employeeForm.hire_date || undefined,
          notes: employeeForm.notes || undefined,
          is_active: editingEmployee.is_active,
        });

        setEmployees(prev => prev.map(e => e.id === updatedEmployee.id ? updatedEmployee : e));
        setIsEmployeeModalOpen(false);
        setIsSavingEmployee(false);
        return;
      }

      // If no password and no existing employee, check if user exists
      // For platschef: try to find existing user and link
      if (!employeeForm.password && userRole === 'platschef' && supabase) {
        // Try to find user by email in admin_users
        const { data: existingUser } = await supabase
          .from('admin_users' as any)
          .select('id')
          .eq('email', employeeForm.email)
          .single();

        if (existingUser && (existingUser as any).id) {
          // Link to existing user
          const savedEmployee = await saveEmployee({
            id: (existingUser as any).id,
            name: employeeForm.name,
            email: employeeForm.email,
            phone: employeeForm.phone || undefined,
            role: employeeForm.role,
            position: employeeForm.position || undefined,
            hire_date: employeeForm.hire_date || undefined,
            notes: employeeForm.notes || undefined,
            is_active: true,
          });

          setEmployees(prev => {
            const existing = prev.find(e => e.id === savedEmployee.id);
            if (existing) {
              return prev.map(e => e.id === savedEmployee.id ? savedEmployee : e);
            }
            return [...prev, savedEmployee];
          });

          setIsEmployeeModalOpen(false);
          setEmployeeForm({
            name: '',
            email: '',
            phone: '',
            role: 'employee',
            position: '',
            hire_date: '',
            notes: '',
            password: '',
          });
          setIsSavingEmployee(false);
          return;
        } else {
          setEmployeeError('Användare med denna e-postadress finns inte. Endast admin kan skapa nya konton.');
          setIsSavingEmployee(false);
          return;
        }
      }

      // If no password and admin, try to find existing user first
      if (!employeeForm.password && userRole === 'admin' && supabase) {
        // First, try to find existing user in admin_users
        // Use case-insensitive search and trim whitespace
        const emailToSearch = employeeForm.email.trim().toLowerCase();
        const { data: existingUser, error: searchError } = await supabase
          .from('admin_users' as any)
          .select('id, email')
          .ilike('email', emailToSearch)
          .maybeSingle();

        if (searchError) {
          console.error('Error searching for user:', searchError);
          // Try alternative search method
          const { data: altUser } = await supabase
            .from('admin_users' as any)
            .select('id, email')
            .eq('email', emailToSearch)
            .maybeSingle();

          if (altUser && (altUser as any).id) {
            // Found user with alternative search, continue
            const savedEmployee = await saveEmployee({
              id: (altUser as any).id,
              name: employeeForm.name,
              email: employeeForm.email,
              phone: employeeForm.phone || undefined,
                role: employeeForm.role,
              position: employeeForm.position || undefined,
              hire_date: employeeForm.hire_date || undefined,
              notes: employeeForm.notes || undefined,
              is_active: true,
            });

            setEmployees(prev => {
              const existing = prev.find(e => e.id === savedEmployee.id);
              if (existing) {
                return prev.map(e => e.id === savedEmployee.id ? savedEmployee : e);
              }
              return [...prev, savedEmployee];
            });

            setIsEmployeeModalOpen(false);
            setEmployeeForm({
              name: '',
              email: '',
              phone: '',
              role: 'employee',
              position: '',
              hire_date: '',
              notes: '',
              password: '',
            });
            setIsSavingEmployee(false);
            return;
          }
        }

        if (existingUser && (existingUser as any).id) {
          // User found, link to existing account
          const savedEmployee = await saveEmployee({
            id: (existingUser as any).id,
            name: employeeForm.name,
            email: employeeForm.email,
            phone: employeeForm.phone || undefined,
            role: employeeForm.role,
            position: employeeForm.position || undefined,
            hire_date: employeeForm.hire_date || undefined,
            notes: employeeForm.notes || undefined,
            is_active: true,
          });

          setEmployees(prev => {
            const existing = prev.find(e => e.id === savedEmployee.id);
            if (existing) {
              return prev.map(e => e.id === savedEmployee.id ? savedEmployee : e);
            }
            return [...prev, savedEmployee];
          });

          setIsEmployeeModalOpen(false);
          setEmployeeForm({
            name: '',
            email: '',
            phone: '',
            role: 'employee',
            position: '',
            hire_date: '',
            notes: '',
            password: '',
          });
          setIsSavingEmployee(false);
          return;
        } else {
          // User not found in admin_users
          // This could mean:
          // 1. User doesn't exist at all
          // 2. User exists in auth.users but not in admin_users (trigger didn't run)
          setEmployeeError(
            `Ingen användare hittades med e-postadressen "${employeeForm.email}" i systemet.\n\n` +
            `Om användaren finns i Supabase Auth men inte i admin_users, kan du:\n` +
            `1. Skapa ett nytt konto med ett lösenord (kommer automatiskt skapa både auth.users och admin_users)\n` +
            `2. Eller manuellt skapa admin_users-posten i Supabase för denna användare`
          );
          setIsSavingEmployee(false);
          return;
        }
      }

    } catch (error: any) {
      console.error('Error saving employee:', error);
      setEmployeeError(error.message || 'Ett fel uppstod vid sparning');
      setIsSavingEmployee(false);
    }
  };

  const handleDeleteEmployee = async (id: string) => {
    if (!confirm('Är du säker på att du vill ta bort denna anställd?')) {
      return;
    }

    try {
      await deleteEmployee(id);
      setEmployees(prev => prev.filter(e => e.id !== id));
    } catch (error) {
      console.error('Error deleting employee:', error);
      alert('Kunde inte ta bort anställd');
    }
  };

  // Read staff data after sign-in, not while the session is still anonymous.
  useEffect(() => {
    if (!isLoggedIn) return;
    let cancelled = false;
    setDogsStatus('loading');
    fetchDogs({ strict: true }).then(loadedDogs => {
      if (cancelled) return;
      setDogs(loadedDogs);
      setDogsStatus('ready');
    }).catch(error => {
      console.error('Error loading dogs:', error);
      if (!cancelled) setDogsStatus('error');
    });
    return () => { cancelled = true; };
  }, [isLoggedIn, dogsRetry]);

  // Load planning history from database on mount
  useEffect(() => {
    if (!isLoggedIn) return;
    const loadPlanningHistory = async () => {
      try {
        const history = await fetchPlanningHistory();
        setPlanningHistory(history);
        // Also update localStorage as backup
        localStorage.setItem('cleverPlanningHistory', JSON.stringify(history));
      } catch (error) {
        console.error('Error loading planning history:', error);
        // Fallback to localStorage
        const saved = localStorage.getItem('cleverPlanningHistory');
        if (saved) {
          setPlanningHistory(JSON.parse(saved));
        }
      }
    };
    loadPlanningHistory();
  }, [isLoggedIn]);

  // Load boarding records from database on mount
  useEffect(() => {
    if (!isLoggedIn) return;
    const loadBoardingRecords = async () => {
      try {
        const records = await fetchBoardingRecords();
        setBoardingRecords(records);
        // Also update localStorage as backup
        localStorage.setItem('cleverBoarding', JSON.stringify(records));
      } catch (error) {
        console.error('Error loading boarding records:', error);
        // Fallback to localStorage
        const saved = localStorage.getItem('cleverBoarding');
        if (saved) {
          setBoardingRecords(JSON.parse(saved));
        }
      }
    };
    loadBoardingRecords();
  }, [isLoggedIn]);

  const savePlanningData = async (cages: Cage[]) => {
    const planningData: PlanningData = {
      id: currentPlanningDate,
      date: currentPlanningDate,
      cages,
      createdAt: new Date().toISOString(),
    };
    const saved = await savePlanningDataToDb(planningData);
    setPlanningHistory(history => [...history.filter(p => p.date !== saved.date), saved]);
    if (activePlanningDate.current === saved.date) setPlanningStaffanstorp(saved.cages);
  };

  const runPlanningChange = async (change: () => Promise<void | false>, success?: string) => {
    if (!planningReady || planningBusy.current) return;
    planningBusy.current = true;
    setPlanningSaving(true);
    setPlanningSaveMessage('');
    try {
      const changed = await change();
      if (changed !== false) setPlanningSaveMessage(success ?? 'Planeringen är sparad.');
    } catch (error) {
      console.error('Fel när planeringen skulle sparas:', error);
      setPlanningSaveMessage('Ändringen kunde inte sparas. Kontrollera planeringen innan du försöker igen.');
    } finally {
      planningBusy.current = false;
      setPlanningSaving(false);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const getInitialCages = (): Cage[] => {
    const cages: Cage[] = [];

    // Add 8 cages
    for (let i = 1; i <= 8; i++) {
      cages.push({
        id: `cage-${i}`,
        name: `Bur ${i}`,
        type: 'cage',
        dogs: []
      });
    }

    // Add 2 free areas
    for (let i = 1; i <= 2; i++) {
      cages.push({
        id: `free-${i}`,
        name: `Fri yta ${i}`,
        type: 'free-area',
        dogs: []
      });
    }

    return cages;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setContractData(prev => ({ ...prev, [name]: value }));
  };

  const saveDog = () => {
    if (!dogForm.name || !dogForm.owner) {
      alert('Namn och ägare krävs');
      return;
    }

    const newDog: Dog = {
      id: editingDog?.id || `${Date.now()}`,
      name: dogForm.name,
      breed: dogForm.breed,
      age: dogForm.age,
      owner: dogForm.owner,
      phone: dogForm.phone,
      email: dogForm.email || undefined,
      notes: dogForm.notes,
      // Only set type if it's not empty string
      type: (dogForm.type && dogForm.type.trim() !== '')
        ? (dogForm.type as 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding')
        : undefined,
      isActive: dogForm.isActive,
      // Contract fields
      ownerAddress: dogForm.ownerAddress || undefined,
      ownerCity: dogForm.ownerCity || undefined,
      ownerPersonalNumber: dogForm.ownerPersonalNumber || undefined,
      chipNumber: dogForm.chipNumber || undefined,
      gender: dogForm.gender || undefined,
      birthDate: dogForm.birthDate || undefined,
      insuranceCompany: dogForm.insuranceCompany || undefined,
      insuranceNumber: dogForm.insuranceNumber || undefined
    };

    // Save to database, then link to customer (existing or newly created)
    saveDogToDb(newDog).then(async (savedDog) => {
      // Update local state
      let updatedDogs;
      if (editingDog) {
        updatedDogs = dogs.map(d => d.id === editingDog.id ? savedDog : d);
      } else {
        updatedDogs = [...dogs, savedDog];
      }
      setDogs(updatedDogs);
      localStorage.setItem('cleverDogs', JSON.stringify(updatedDogs));

      // Customer linking
      try {
        const { saveCustomer, setCustomerDogs, getCustomerDogIds, getCustomers } = await import('../lib/database');
        let customerId = dogForm.ownerCustomerId;
        if (!customerId && dogForm.owner.trim()) {
          // Try to reuse an existing customer with the same email if email matches; otherwise create new
          const allCustomers = await getCustomers();
          const existing = dogForm.email
            ? allCustomers.find(c => c.email.toLowerCase() === dogForm.email.toLowerCase())
            : undefined;
          if (existing) {
            customerId = existing.id;
          } else {
            const created = await saveCustomer({
              name: dogForm.owner.trim(),
              email: dogForm.email?.trim() || `${savedDog.id}@noemail.local`,
              phone: dogForm.phone || null,
              address: dogForm.ownerAddress || null,
              city: dogForm.ownerCity || null,
              personal_number: dogForm.ownerPersonalNumber || null,
            } as any);
            customerId = created.id;
          }
        }
        if (customerId) {
          const currentDogIds = await getCustomerDogIds(customerId);
          if (!currentDogIds.includes(savedDog.id)) {
            await setCustomerDogs(customerId, [...currentDogIds, savedDog.id]);
          }
        }
      } catch (linkErr) {
        console.error('Failed to link customer to dog:', linkErr);
      }
    }).catch((error) => {
      console.error('Error saving dog:', error);
      // Fallback to localStorage
      let updatedDogs;
      if (editingDog) {
        updatedDogs = dogs.map(d => d.id === editingDog.id ? newDog : d);
      } else {
        updatedDogs = [...dogs, newDog];
      }
      setDogs(updatedDogs);
      localStorage.setItem('cleverDogs', JSON.stringify(updatedDogs));
    });
    setIsDogModalOpen(false);
    setEditingDog(null);
    setDogForm({ name: '', breed: '', age: '', owner: '', phone: '', email: '', notes: '', type: '', isActive: true, ownerAddress: '', ownerCity: '', ownerPersonalNumber: '', chipNumber: '', gender: '', birthDate: '', insuranceCompany: '', insuranceNumber: '', ownerCustomerId: null });
  };

  const deleteDog = async (id: string) => {
    if (confirm('Är du säker på att du vill ta bort denna hund?')) {
      try {
        await deleteDogFromDb(id);
        const updatedDogs = dogs.filter(d => d.id !== id);
        setDogs(updatedDogs);
        localStorage.setItem('cleverDogs', JSON.stringify(updatedDogs));
      } catch (error) {
        console.error('Error deleting dog:', error);
        // Still update local state even if DB fails
        const updatedDogs = dogs.filter(d => d.id !== id);
        setDogs(updatedDogs);
        localStorage.setItem('cleverDogs', JSON.stringify(updatedDogs));
      }
    }
  };

  const openDogModal = async (dog?: Dog) => {
    if (dog) {
      setEditingDog(dog);
      // Look up which customer (if any) is linked to this dog so the
      // owner selector shows "linked to existing customer" instead of
      // proposing to create a new one.
      let linkedCustomersResult: Customer[] = [];
      try {
        linkedCustomersResult = await getDogCustomers(dog.id);
      } catch (e) {
        console.error('getDogCustomers failed', e);
      }
      setLinkedCustomers(linkedCustomersResult);
      const linkedCustomerId = linkedCustomersResult[0]?.id ?? null;
      setDogForm({
        name: dog.name,
        breed: dog.breed,
        age: dog.age,
        owner: dog.owner,
        phone: dog.phone,
        email: dog.email || '',
        notes: dog.notes || '',
        type: dog.type || '',
        isActive: dog.isActive !== undefined ? dog.isActive : true,
        ownerAddress: dog.ownerAddress || '',
        ownerCity: dog.ownerCity || '',
        ownerPersonalNumber: dog.ownerPersonalNumber || '',
        chipNumber: dog.chipNumber || '',
        gender: dog.gender || '',
        birthDate: dog.birthDate || '',
        insuranceCompany: dog.insuranceCompany || '',
        insuranceNumber: dog.insuranceNumber || '',
        ownerCustomerId: linkedCustomerId,
      });
    } else {
      setEditingDog(null);
      setLinkedCustomers([]);
      setDogForm({ name: '', breed: '', age: '', owner: '', phone: '', email: '', notes: '', type: '', isActive: true, ownerAddress: '', ownerCity: '', ownerPersonalNumber: '', chipNumber: '', gender: '', birthDate: '', insuranceCompany: '', insuranceNumber: '', ownerCustomerId: null });
    }
    setIsDogModalOpen(true);
  };

  const handleDragStart = (_e: React.DragEvent, dog: Dog) => {
    setDraggedDog(dog);
  };

  const handleDragEnd = () => {
    setDraggedDog(null);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleInfoClick = (e: React.MouseEvent, dog: Dog) => {
    e.stopPropagation();
    e.preventDefault();
    openDogModal(dog);
  };

  const saveBoardingRecord = () => {
    if (!selectedDogForBoarding || !boardingForm.startDate || !boardingForm.endDate) {
      alert('Välj hund och datum krävs');
      return;
    }

    const selectedDog = dogs.find(d => d.id === selectedDogForBoarding);
    if (!selectedDog) return;

    const recordToSave: BoardingRecord = editingBoardingRecord
      ? {
        ...editingBoardingRecord,
        dogId: selectedDogForBoarding,
        dogName: selectedDog.name,
        startDate: boardingForm.startDate,
        endDate: boardingForm.endDate,
        notes: boardingForm.notes || undefined
      }
      : {
        id: `${Date.now()}`,
        dogId: selectedDogForBoarding,
        dogName: selectedDog.name,
        startDate: boardingForm.startDate,
        endDate: boardingForm.endDate,
        notes: boardingForm.notes || undefined,
        createdAt: new Date().toISOString(),
        isArchived: false
      };

    // Save to database
    saveBoardingRecordToDb(recordToSave).then((savedRecord) => {
      const updatedRecords = editingBoardingRecord
        ? boardingRecords.map(r => r.id === editingBoardingRecord.id ? savedRecord : r)
        : [...boardingRecords, savedRecord];
      setBoardingRecords(updatedRecords);
      localStorage.setItem('cleverBoarding', JSON.stringify(updatedRecords));
    }).catch((error) => {
      console.error('Error saving boarding record:', error);
      // Fallback to localStorage
      const updatedRecords = editingBoardingRecord
        ? boardingRecords.map(r => r.id === editingBoardingRecord.id ? recordToSave : r)
        : [...boardingRecords, recordToSave];
      setBoardingRecords(updatedRecords);
      localStorage.setItem('cleverBoarding', JSON.stringify(updatedRecords));
    });

    setIsBoardingModalOpen(false);
    setBoardingForm({ startDate: '', endDate: '', notes: '' });
    setSelectedDogForBoarding('');
    setBoardingDogSearch(''); // Clear search when closing
    setIsBoardingDogDropdownOpen(false); // Close dropdown when closing modal
    setEditingBoardingRecord(null);
  };

  const deleteBoardingRecord = async (id: string) => {
    if (confirm('Är du säker på att du vill ta bort denna registrering?')) {
      try {
        await deleteBoardingRecordFromDb(id);
        const updatedRecords = boardingRecords.filter(r => r.id !== id);
        setBoardingRecords(updatedRecords);
        localStorage.setItem('cleverBoarding', JSON.stringify(updatedRecords));
      } catch (error) {
        console.error('Error deleting boarding record:', error);
        // Still update local state
        const updatedRecords = boardingRecords.filter(r => r.id !== id);
        setBoardingRecords(updatedRecords);
        localStorage.setItem('cleverBoarding', JSON.stringify(updatedRecords));
      }
    }
  };

  const openBoardingModal = (record?: BoardingRecord) => {
    if (record) {
      setEditingBoardingRecord(record);
      setBoardingForm({
        startDate: record.startDate,
        endDate: record.endDate,
        notes: record.notes || ''
      });
      setSelectedDogForBoarding(record.dogId);
    } else {
      setEditingBoardingRecord(null);
      setBoardingForm({ startDate: '', endDate: '', notes: '' });
      setSelectedDogForBoarding('');
      setBoardingDogSearch(''); // Clear search when opening new
      setIsBoardingDogDropdownOpen(false); // Close dropdown when opening new
    }
    setIsBoardingModalOpen(true);
  };

  // Helper function to format time to HH:mm (remove seconds if present)
  const formatTime = (time: string): string => {
    if (!time) return '';
    // If time includes seconds (HH:mm:ss), remove them
    if (time.includes(':') && time.split(':').length === 3) {
      return time.substring(0, 5); // Return HH:mm
    }
    return time; // Already in HH:mm format
  };

  // Auto-archive records whenever boardingRecords changes
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    const recordsToArchive = boardingRecords.filter(record =>
      record.endDate < today && !record.isArchived
    );

    if (recordsToArchive.length > 0) {
      // Archive all records that need archiving
      Promise.all(
        recordsToArchive.map(record => {
          const archivedRecord = { ...record, isArchived: true };
          return saveBoardingRecordToDb(archivedRecord).catch((error) => {
            console.error('Error archiving record:', error);
            return archivedRecord; // Return the local copy if DB save fails
          });
        })
      ).then((archivedRecords) => {
        const updatedRecords = boardingRecords.map(record => {
          const archived = archivedRecords.find(ar => ar.id === record.id);
          return archived || record;
        });
        setBoardingRecords(updatedRecords);
        localStorage.setItem('cleverBoarding', JSON.stringify(updatedRecords));
      });
    }
  }, [boardingRecords]);

  // Load meetings after login so the dashboard has an authenticated read.
  useEffect(() => {
    if (!isLoggedIn) return;
    const loadMeetings = async () => {
      try {
        const loadedMeetings = await getMeetings();
        setMeetings(loadedMeetings);
      } catch (error) {
        console.error('Error loading meetings:', error);
      }
    };
    loadMeetings();
  }, [isLoggedIn]);

  // Load applications from the shared database only in the manager inbox.
  const inRequestsHub = currentView === 'applications' || currentView === 'booking-requests' || currentView === 'other-requests';
  useEffect(() => {
    if (!isLoggedIn || !inRequestsHub || (userRole !== 'admin' && userRole !== 'platschef')) return;

    let active = true;
    setApplicationsLoading(true);
    setApplicationsLoadError(false);
    const filters = applicationsFilter === 'all' ? undefined : { status: applicationsFilter };
    void getApplications(filters).then(rows => {
      if (active) setApplications(rows);
    }).catch(() => {
      if (active) {
        setApplications([]);
        setApplicationsLoadError(true);
      }
    }).finally(() => { if (active) setApplicationsLoading(false); });
    return () => { active = false; };
  }, [isLoggedIn, inRequestsHub, userRole, applicationsFilter]);

  // Redirect employees and platschef away from restricted views
  useEffect(() => {
    if (userRole === 'employee' && (currentView === 'contracts' || currentView === 'statistics' || currentView === 'settings' || currentView === 'applications')) {
      setCurrentView('dashboard');
    }
    // Platschef cannot access contracts and statistics
    if (userRole === 'platschef' && (currentView === 'contracts' || currentView === 'statistics')) {
      setCurrentView('dashboard');
    }
  }, [userRole, currentView]);

  // Close contract dog dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (isContractDogDropdownOpen && !target.closest('.contract-dog-dropdown')) {
        setIsContractDogDropdownOpen(false);
        setContractDogSearch('');
      }
    };

    if (isContractDogDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isContractDogDropdownOpen]);

  // Close boarding dog dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (isBoardingDogDropdownOpen && !target.closest('.boarding-dog-dropdown')) {
        setIsBoardingDogDropdownOpen(false);
        setBoardingDogSearch('');
      }
    };

    if (isBoardingDogDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isBoardingDogDropdownOpen]);

  const getBoardingRecordsByMonth = (records: BoardingRecord[], year: string) => {
    const recordsByMonth: { [key: string]: BoardingRecord[] } = {};

    records.forEach(record => {
      const recordYear = new Date(record.startDate).getFullYear().toString();
      if (recordYear === year) {
        const month = new Date(record.startDate).getMonth();
        const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;

        if (!recordsByMonth[monthKey]) {
          recordsByMonth[monthKey] = [];
        }
        recordsByMonth[monthKey].push(record);
      }
    });

    // Sort months and records within each month
    Object.keys(recordsByMonth).forEach(monthKey => {
      recordsByMonth[monthKey].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
    });

    return recordsByMonth;
  };

  const categorizeBoardingRecords = (records: BoardingRecord[]) => {
    const today = new Date().toISOString().split('T')[0];

    return {
      future: records.filter(record => record.startDate > today),
      ongoing: records.filter(record => record.startDate <= today && record.endDate >= today),
      archived: records.filter(record => record.endDate < today)
    };
  };

  const getMonthName = (monthKey: string) => {
    const monthNames = [
      'Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni',
      'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December'
    ];
    const month = parseInt(monthKey.split('-')[1]) - 1;
    return monthNames[month];
  };

  // Statistics calculation functions
  const calculateDogIncome = (dog: Dog): number => {
    // Safety checks
    if (!dog) return 0;

    // Only calculate income if dog has a type (excluding singleDay and boarding)
    if (!dog.type || dog.type === 'singleDay' || dog.type === 'boarding') return 0;

    return calculateDogIncomeForType(dog.type);
  };

  // Helper function to calculate income for a specific dog type
  const calculateDogIncomeForType = (type: string | undefined): number => {
    if (!type) return 0;
    const prices = PRICES;
    switch (type) {
      case 'fulltime':
        return prices.fulltime;
      case 'parttime-3':
        return prices.parttime3;
      case 'parttime-2':
        return prices.parttime2;
      default:
        return 0;
    }
  };

  const calculateBoardingIncome = (filter: StatisticsFilter): number => {
    const prices = PRICES;
    let filteredRecords = boardingRecords;

    if (filter.period === 'year' && filter.year) {
      filteredRecords = filteredRecords.filter(record => {
        const recordYear = new Date(record.startDate).getFullYear();
        return recordYear === filter.year;
      });
    } else if (filter.period === 'month' && filter.year && filter.month) {
      filteredRecords = filteredRecords.filter(record => {
        const recordDate = new Date(record.startDate);
        return recordDate.getFullYear() === filter.year &&
          recordDate.getMonth() + 1 === filter.month;
      });
    }

    return filteredRecords.length * prices.boarding;
  };

  // Calculate single day income from planning history - counts ONLY actual planned days per singleDay dog
  // This ensures that singleDay dogs are only counted when they were actually planned, not just because they exist
  const calculateSingleDayIncome = (filter: StatisticsFilter, validDogsList: Dog[]): number => {
    if (!statisticsFilter.includeSingleDays) return 0;

    let filteredPlanning = planningHistory.filter(p => p.cages && Array.isArray(p.cages));

    // Filter by period
    if (filter.period === 'year' && filter.year) {
      filteredPlanning = filteredPlanning.filter(p => {
        const planYear = new Date(p.date).getFullYear();
        return planYear === filter.year;
      });
    } else if (filter.period === 'month' && filter.year && filter.month) {
      filteredPlanning = filteredPlanning.filter(p => {
        const planDate = new Date(p.date);
        return planDate.getFullYear() === filter.year &&
          planDate.getMonth() + 1 === filter.month;
      });
    } else if (filter.period === 'all') {
      // For 'all' period, count all planning history
      // No additional filtering needed
    }

    // Count how many times each singleDay dog was actually planned (in cages) during the period
    let totalSingleDayDays = 0;
    const processedDogs = new Set<string>(); // Track which dogs we've counted per date to avoid duplicates

    filteredPlanning.forEach(plan => {
      if (!plan.cages || !plan.date) return;

      plan.cages.forEach(cage => {
        if (!cage.dogs || !Array.isArray(cage.dogs)) return;

        cage.dogs.forEach(dogId => {
          // Find the dog to check if it's a singleDay dog
          const dog = validDogsList.find((d: Dog) => d.id === dogId);
          if (dog && dog.type === 'singleDay') {
            // Use date + dogId as unique key to avoid counting same dog twice on same date
            const key = `${plan.date}-${dogId}`;
            if (!processedDogs.has(key)) {
              processedDogs.add(key);
              totalSingleDayDays++;
            }
          }
        });
      });
    });

    // Multiply by price - each planned day counts as one singleDay service
    return totalSingleDayDays * PRICES.singleDay;
  };

  // Calculate boarding income with proper day count
  // IMPORTANT: Only counts boarding records that overlap with the filter period
  const calculateBoardingIncomeDetailed = (filter: StatisticsFilter): number => {
    if (!statisticsFilter.includeBoarding) return 0;

    const prices = PRICES;

    // Don't exclude archived records for statistics — they still count for past periods
    let filteredRecords = boardingRecords;

    // Filter by period
    if (filter.period === 'year' && filter.year) {
      filteredRecords = filteredRecords.filter(record => {
        const startDate = new Date(record.startDate);
        const endDate = new Date(record.endDate);
        const filterStart = new Date(filter.year!, 0, 1);
        const filterEnd = new Date(filter.year!, 11, 31);

        // Check if boarding period overlaps with filter year
        return startDate <= filterEnd && endDate >= filterStart;
      });
    } else if (filter.period === 'month' && filter.year && filter.month) {
      filteredRecords = filteredRecords.filter(record => {
        const startDate = new Date(record.startDate);
        const endDate = new Date(record.endDate);
        const filterStart = new Date(filter.year!, filter.month! - 1, 1);
        const filterEnd = new Date(filter.year!, filter.month!, 0); // Last day of month

        // Check if boarding period overlaps with filter month
        return startDate <= filterEnd && endDate >= filterStart;
      });
    }
    // For 'all' period, we count all records

    // Calculate total days and income - only for records that actually overlap with the period
    let totalDays = 0;
    filteredRecords.forEach(record => {
      const startDate = new Date(record.startDate);
      const endDate = new Date(record.endDate);

      if (filter.period === 'month' && filter.year && filter.month) {
        // Calculate only days within the filtered month
        const filterStart = new Date(filter.year, filter.month - 1, 1);
        const filterEnd = new Date(filter.year, filter.month, 0); // Last day of month

        const actualStart = startDate > filterStart ? startDate : filterStart;
        const actualEnd = endDate < filterEnd ? endDate : filterEnd;

        // Only count if there's an overlap
        if (actualStart <= actualEnd) {
          const daysDiff = Math.ceil((actualEnd.getTime() - actualStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
          totalDays += daysDiff;
        }
      } else if (filter.period === 'year' && filter.year) {
        // Calculate only days within the filtered year
        const filterStart = new Date(filter.year, 0, 1);
        const filterEnd = new Date(filter.year, 11, 31);

        const actualStart = startDate > filterStart ? startDate : filterStart;
        const actualEnd = endDate < filterEnd ? endDate : filterEnd;

        // Only count if there's an overlap
        if (actualStart <= actualEnd) {
          const daysDiff = Math.ceil((actualEnd.getTime() - actualStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
          totalDays += daysDiff;
        }
      } else {
        // For 'all' period: count all days in boarding period
        const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        totalDays += daysDiff;
      }
    });

    return totalDays * prices.boarding;
  };

  const getStatistics = (): DogStatistics => {
    // Ensure we have valid dogs data
    let validDogs = dogs.filter(dog => dog && dog.id);

    // Filter by active/inactive status
    if (statisticsFilter.includeActive && !statisticsFilter.includeInactive) {
      validDogs = validDogs.filter(dog => dog.isActive !== false); // Default true if undefined
    } else if (!statisticsFilter.includeActive && statisticsFilter.includeInactive) {
      validDogs = validDogs.filter(dog => dog.isActive === false);
    } else if (!statisticsFilter.includeActive && !statisticsFilter.includeInactive) {
      validDogs = []; // No dogs if both are excluded
    }

    const filteredDogs = validDogs;

    const totalDaycareIncome = filteredDogs.reduce((sum, dog) => sum + calculateDogIncome(dog), 0);
    const totalBoardingIncome = calculateBoardingIncomeDetailed(statisticsFilter);
    const totalSingleDayIncome = calculateSingleDayIncome(statisticsFilter, filteredDogs);

    // Prices from PRICES are inclusive of VAT, so this is the total with VAT
    const totalIncomeWithVAT = totalDaycareIncome + totalBoardingIncome + totalSingleDayIncome;
    // Calculate income without VAT by dividing by (1 + VAT_RATE)
    const totalIncomeWithoutVAT = totalIncomeWithVAT / (1 + VAT_RATE);

    // Income by type (monthly subscriptions)
    const incomeByType = {
      fulltime: filteredDogs
        .filter(dog => dog && dog.type === 'fulltime')
        .reduce((sum, dog) => sum + calculateDogIncome(dog), 0),
      parttime3: filteredDogs
        .filter(dog => dog && dog.type === 'parttime-3')
        .reduce((sum, dog) => sum + calculateDogIncome(dog), 0),
      parttime2: filteredDogs
        .filter(dog => dog && dog.type === 'parttime-2')
        .reduce((sum, dog) => sum + calculateDogIncome(dog), 0),
      singleDay: totalSingleDayIncome,
      boarding: totalBoardingIncome
    };

    // Income by category
    const incomeByCategory = {
      daycare: totalDaycareIncome,
      boarding: totalBoardingIncome,
      singleDays: totalSingleDayIncome
    };

    return {
      totalDogs: filteredDogs.length,
      totalIncome: totalIncomeWithoutVAT,
      totalIncomeWithVAT: totalIncomeWithVAT,
      totalIncomeWithoutVAT: totalIncomeWithoutVAT,
      incomeByType,
      incomeByCategory
    };
  };

  const handleDrop = (cageId: string) => {
    if (!draggedDog) return;
    const updatedCages = assignPlanningDog(planningStaffanstorp, cageId, draggedDog.id);
    setDraggedDog(null);
    void runPlanningChange(() => savePlanningData(updatedCages));
  };

  const removeDogFromCage = (cageId: string, dogId: string) => {
    const updatedCages = planningStaffanstorp.map(cage => cage.id === cageId
      ? { ...cage, dogs: (cage.dogs ?? []).filter(id => id !== dogId) }
      : cage);
    void runPlanningChange(() => savePlanningData(updatedCages));
  };

  const resetCages = () => {
    if (!planningReady || planningBusy.current) return;
    if (confirm('Är du säker på att du vill återställa alla burar för denna dag?')) {
      void runPlanningChange(() => savePlanningData(createInitialCages()));
    }
  };

  const copyPlanningFromDate = (sourceDate: string, includeBoarding: boolean) => {
    if (sourceDate >= currentPlanningDate) {
      setPlanningSaveMessage('Välj ett tidigare datum att kopiera från.');
      setIsCopyModalOpen(false);
      return;
    }
    void runPlanningChange(async () => {
      const sourcePlanning = await getPlanningForDate(sourceDate);
      if (!sourcePlanning) {
        setIsCopyModalOpen(false);
        setPlanningSaveMessage(`Ingen planering hittades för ${formatPlanningDate(sourceDate)}.`);
        return false;
      }
      const boardingDogIds = new Set([
        ...dogs.filter(dog => dog.type === 'boarding').map(dog => dog.id),
        ...boardingRecords.filter(record =>
          !record.isArchived && [sourceDate, currentPlanningDate].some(date =>
            record.startDate <= date && record.endDate >= date
          )
        ).map(record => record.dogId),
      ]);
      setIsCopyModalOpen(false);
      await savePlanningData(copyPlanningAssignments(sourcePlanning.cages, includeBoarding ? new Set() : boardingDogIds));
    }, `Planeringen kopierades från ${formatPlanningDate(sourceDate)}.`);
  };

  const isFixedDaycare = (data: ContractData) =>
    !!data.fixedDaycareDraft && (data.contractType === 'daycare' || data.contractType === 'partTime');

  const generateContractHTML = (): string => {
    const escape = (value: string) => value.replace(/[&<>"']/g, character =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character);
    const safeData = Object.fromEntries(Object.entries(contractData).map(([key, value]) =>
      [key, typeof value === 'string' ? escape(value) : value])) as unknown as ContractData;
    return renderContractHTML(safeData);
  };

  const renderContractHTML = (contractData: ContractData): string => {
    const fixed = isFixedDaycare(contractData);
    const provider = fixed && !contractData.useExistingProvider ? `
      <span class="fl"><strong>Avtalspart:</strong> ${contractData.providerName || 'bekräftas'}</span>
      <span class="fl"><strong>Org.nr:</strong> ${contractData.providerRegistration || 'bekräftas'}</span>
      <span class="fl"><strong>Besöksadress:</strong> ${contractData.providerVisitAddress || 'bekräftas'}</span>
    ` : `
      <span class="fl"><strong>Företag:</strong> CleverDog</span>
      <span class="fl"><strong>Org.nr:</strong> 20020922-5325</span>
      <span class="fl"><strong>Adress:</strong> ${CURRENT_VISIT_ADDRESS}</span>
    `;
    const draftBadge = fixed && !contractData.omitDraftMark ? '<p style="color:#9a3412;font-weight:bold">UTKAST – EJ FÖR SIGNERING</p>' : '';
    const displayDate = (value?: string) => value ? value.split('-').reverse().join('/') : 'bekräftas';
    const fixedPeriod = `
      <h2>11. Inskolning och avtalstid</h2>
      <p><strong>Inskolningsstart:</strong> ${displayDate(contractData.onboardingStart)}.</p>
      <p><strong>Avtalets sista dag:</strong> ${displayDate(contractData.endDate)}. Avtalet upphör vid slutdagen.</p>
      <p>Ordinarie dagisstart, veckodagar och eventuell uppsägning före slutdagen bekräftas innan signering.</p>
    `;
    const onboardingPayment = fixed ? `
      <p><strong>Inskolning:</strong> ${contractData.onboardingFee || '__________'} SEK totalt som engångsavgift.</p>
      <p>Avgift för del av månad bekräftas innan signering.</p>
    ` : '';
    const holidayException = fixed ? '<p>Om den angivna inskolningsstarten infaller på en röd dag gäller datumet som ett undantag från ordinarie stängning.</p>' : '';

    // Format date as DD/MM/YYYY
    const formatDate = (dateString: string) => {
      const date = new Date(dateString);
      return `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`;
    };

    const today = formatDate(new Date().toISOString());

    // Daycare contract uses a completely different template
    if (contractData.contractType === 'daycare') {
      return `
      <style>
        .c * { box-sizing: border-box; }
        .c {
          font-family: Georgia, 'Times New Roman', serif;
          font-size: 9.5pt;
          line-height: 1.6;
          color: #1a1a1a;
        }
        .c .header {
          border-bottom: 3px solid #1e3a5f;
          padding-bottom: 10px;
          margin-bottom: 14px;
          display: table;
          width: 100%;
        }
        .c .header-left { display: table-cell; vertical-align: middle; width: 60px; }
        .c .header-right { display: table-cell; vertical-align: middle; text-align: right; }
        .c .header-right .company { font-size: 16pt; font-weight: 700; color: #1e3a5f; letter-spacing: 1px; }
        .c .header-right .tagline { font-size: 7.5pt; color: #888; font-style: italic; margin-top: 2px; }
        .c h1 {
          text-align: center;
          font-size: 15pt;
          font-weight: 700;
          color: #1e3a5f;
          margin: 0 0 6px 0;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        .c .subtitle { text-align: center; font-size: 8pt; color: #777; margin-bottom: 12px; }
        .c h2 {
          font-size: 9.5pt;
          font-weight: 700;
          color: #1e3a5f;
          margin: 14px 0 4px 0;
          padding: 3px 0 3px 8px;
          border-left: 3px solid #f97316;
          background: #f7f8fa;
        }
        .c p { margin: 4px 0; }
        .c ul { margin: 4px 0; padding-left: 22px; list-style-type: disc; }
        .c li { margin-bottom: 2px; }
        .c .parties { margin: 10px 0; }
        .c .party {
          border: 1px solid #e0e0e0;
          border-radius: 4px;
          padding: 8px 12px;
          margin: 8px 0;
          background: #fcfcfc;
        }
        .c .party-label {
          font-size: 7pt;
          text-transform: uppercase;
          letter-spacing: 1.5px;
          color: #f97316;
          font-weight: 700;
          margin-bottom: 4px;
          display: block;
        }
        .c .fl { display: block; margin: 2px 0; font-size: 9pt; }
        .c .fl strong { color: #555; font-weight: 600; }
        .c .sig {
          margin-top: 24px;
          border-top: 2px solid #1e3a5f;
          padding-top: 14px;
        }
        .c .sig-line { border-top: 1px solid #444; width: 200px; display: inline-block; margin-bottom: 2px; }
        .c .dt-line { border-bottom: 1px solid #444; width: 200px; display: inline-block; margin: 0 5px; }
        .c table { width: 100%; margin-top: 10px; }
        .c td { width: 50%; vertical-align: top; padding-top: 3px; }
        .c .sig-lbl { font-size: 7.5pt; color: #666; }
      </style>
      <div class="c">
        ${draftBadge}
        <div class="header">
          <div class="header-left">
            <img src="${dogLogo}" alt="CleverDog" style="height: 44px; width: auto;" />
          </div>
          <div class="header-right">
            <div class="company">CleverDog</div>
            <div class="tagline">Professionell hundomsorg i Staffanstorp</div>
          </div>
        </div>

        <h1>Avtal om hunddagis</h1>
        <p class="subtitle">Avtal mellan hunddagis och hundägare</p>

        <div class="parties">
          <div class="party">
            <span class="party-label">Hunddagis</span>
            ${provider}
            <span class="fl"><strong>E-post:</strong> info@cleverdog.se</span>
          </div>
          <div class="party">
            <span class="party-label">Hundägare</span>
            <span class="fl"><strong>Namn:</strong> ${contractData.customerName || '______________________________'}</span>
            <span class="fl"><strong>Personnummer:</strong> ${contractData.personalNumber || '______________________________'}</span>
            <span class="fl"><strong>Adress:</strong> ${contractData.customerAddress ? contractData.customerAddress + (contractData.customerCity ? ', ' + contractData.customerCity : '') : '______________________________'}</span>
            <span class="fl"><strong>Telefon:</strong> ${contractData.customerPhone || '______________________________'}</span>
            <span class="fl"><strong>E-post:</strong> ${contractData.customerEmail || '______________________________'}</span>
          </div>
        </div>

        <p>${fixed ? 'Avtalet gäller den hund eller de hundar som anges nedan.' : 'Avtalet gäller nedanstående hund.'}</p>

        <div class="s">
          <h2>1. Uppgifter om hunden</h2>
          <div class="party">
            <span class="fl"><strong>Hundens namn:</strong> ${contractData.dogName || ''}</span>
            <span class="fl"><strong>Ras:</strong> ${contractData.dogBreed || ''} &nbsp;&nbsp; <strong>Kön:</strong> ${contractData.dogGender || ''}</span>
            <span class="fl"><strong>Födelsedatum:</strong> ${contractData.dogBirthDate || ''} &nbsp;&nbsp; <strong>Chipnummer:</strong> ${contractData.chipNumber || ''}</span>
            <span class="fl"><strong>Försäkringsbolag:</strong> ${contractData.dogInsuranceCompany || ''} &nbsp;&nbsp; <strong>Nr:</strong> ${contractData.dogInsuranceNumber || ''}</span>
          </div>
        </div>

        <div class="s">
          <h2>2. Avtalets omfattning</h2>
          <p>Hunddagiset åtar sig att tillhandahålla daglig tillsyn, omsorg, rastning och aktivering av hunden i en trygg och säker miljö, i enlighet med gällande lagstiftning samt Jordbruksverkets föreskrifter.</p>
          <p>Hunden vistas i box tillsammans med andra hundar eller enskilt beroende på behov, temperament och hälsotillstånd.</p>
        </div>

        <div class="s">
          <h2>3. Hundägarens ansvar</h2>
          <p>Hundägaren ansvarar för att:</p>
          <ul>
            <li>Lämna korrekta och fullständiga uppgifter om hundens hälsa och beteende</li>
            <li>Informera om sjukdom, medicinering, löp eller andra förändringar</li>
            <li>Säkerställa att hunden är försäkrad under hela avtalstiden</li>
          </ul>
          <p>Hundar med aggressivt eller olämpligt beteende kan nekas plats.</p>
        </div>

        <div class="s">
          <h2>4. Vaccinationer</h2>
          <p>För att hunden ska kunna vistas på hunddagiset krävs att den är fullt vaccinerad enligt gällande rekommendationer.</p>
          <p>Obligatoriska vaccinationer är:</p>
          <ul>
            <li>Valpsjuka (CDV)</li>
            <li>Hepatit (HCC)</li>
            <li>Parvovirus (CPV)</li>
            <li>Kennelhosta</li>
            <li>Leptospiros</li>
            <li>Rabies</li>
          </ul>
          <p>Hundägaren ansvarar för att samtliga vaccinationer är giltiga och uppdaterade under hela avtalstiden. Hunddagiset har rätt att begära giltigt vaccinationsintyg.</p>
          <p>Hund som inte uppfyller vaccinationskraven kan nekas plats utan rätt till reducering eller återbetalning av avgift.</p>
        </div>

        <div class="s">
          <h2>5. Hunddagisets ansvar</h2>
          <p>Hunddagiset ansvarar för:</p>
          <ul>
            <li>Daglig tillsyn och omsorg</li>
            <li>Professionell och trygg hantering av hundarna</li>
            <li>Rutiner för hygien, säkerhet och djurvälfärd</li>
          </ul>
          <p>Vid sjukdom eller olycka har hunddagiset rätt att kontakta veterinär. Samtliga kostnader belastar hundägaren.</p>
        </div>

        <div class="s">
          <h2>6. Öppettider, hämtning och förseningsavgift</h2>
          <p>Hunddagisets ordinarie öppettider är:</p>
          <ul>
            <li>Måndag–torsdag: till kl. 18.00</li>
            <li>Fredag: till kl. 17.00</li>
          </ul>
          <p>Hunden ska hämtas senast vid angiven stängningstid.</p>
          <p>Vid försenad hämtning debiteras 200 SEK per påbörjad timme.</p>
          <p>Hämtning kan ske upp till en timme efter stängning, dock senast kl. 19.00.</p>
          <p>Om hunden inte hämtas senast kl. 19.00 övergår vistelsen automatiskt till hundpensionat, och hundägaren debiteras extra enligt gällande prislista för hundpensionat.</p>
        </div>

        <div class="s">
          <h2>7. Röda dagar och helgdagar</h2>
          <p>Hunddagiset är stängt på samtliga röda dagar och helgdagar enligt svensk kalender.</p>
          ${holidayException}
          <p>Dagen före röd dag är hunddagiset öppet till kl. 14.00.</p>
          <p>Hämtning ska ske senast vid denna tid. Försenad hämtning debiteras enligt gällande villkor.</p>
        </div>

        <div class="s">
          <h2>8. Semester</h2>
          <p>Hunddagiset har 28 dagars semester per år.</p>
          <p>Under semestertiden sker ingen reducering eller återbetalning av månadsavgiften.</p>
          <p>Avgiften avser en reserverad plats på hunddagiset och gäller oavsett faktisk närvaro.</p>
        </div>

        <div class="s">
          <h2>9. Löp</h2>
          <p>Om en tik börjar löpa och samtliga boxar avsedda för löptikar redan är upptagna, kan hunden inte tas emot på hunddagiset under löpperioden. Hunden ska då stanna hemma tills löpet är avslutat.</p>
          <p>Ingen reducering eller återbetalning av avgiften sker under denna period.</p>
        </div>

        <div class="s">
          <h2>10. Betalning</h2>
          <p>${fixed ? 'Månadsavgift totalt för de hundar som anges i avtalet:' : 'Avgift enligt överenskommet abonnemang:'} ${contractData.price ? contractData.price + ' SEK/månad' : '__________ SEK/månad'}.</p>
          ${onboardingPayment}
          <p>Betalning sker månadsvis enligt faktura.</p>
          <p>Vid utebliven betalning kan platsen sägas upp med omedelbar verkan.</p>
        </div>

        <div class="s">
          ${fixed ? fixedPeriod : `<h2>11. Uppsägning</h2>
          <p>Uppsägningstiden är en (1) kalendermånad och räknas från nästkommande månadsskifte, oavsett vilket datum uppsägningen lämnas in.</p>
          <p>Exempel:</p>
          <ul>
            <li>Om uppsägning sker 15 januari 2026, gäller platsen och avgiften till och med 1 mars 2026.</li>
            <li>Om uppsägning sker 1 januari 2026, gäller platsen och avgiften till och med 1 mars 2026.</li>
          </ul>
          <p>Under uppsägningstiden debiteras full avgift oavsett faktisk närvaro.</p>`}
        </div>

        <div class="s">
          <h2>12. Ansvarsbegränsning</h2>
          <p>Hunddagiset ansvarar inte för skador, sjukdom eller olyckor som uppstår till följd av hundens eget beteende, ålder eller hälsotillstånd, såvida inte grov vårdslöshet föreligger.</p>
        </div>

        <div class="sig">
          <p style="font-size: 8pt; color: #777; margin-bottom: 6px;">Genom underskrift bekräftar parterna att de tagit del av och godkänner ovanstående villkor.</p>
          <p>Ort och datum: <span class="dt-line"></span></p>
          <table style="margin-top: 24px;">
            <tr>
              <td>
                <div class="sig-line"></div>
                <p class="sig-lbl">Hundägare</p>
                <p style="margin-top: 6px; font-size: 8.5pt;">${contractData.customerName || '_________________________'}</p>
              </td>
              <td>
                <div class="sig-line"></div>
                <p class="sig-lbl">${fixed && !contractData.useExistingProvider ? (contractData.providerName || 'Hunddagis') : 'CleverDog'}</p>
                ${fixed && !contractData.useExistingProvider && contractData.providerSigner ? `<p>${contractData.providerSigner}</p>` : ''}
                <p style="margin-top: 6px; font-size: 8.5pt;">_________________________</p>
              </td>
            </tr>
          </table>
        </div>
      </div>
      `;
    }

    // Part-time contract uses the same comprehensive template as daycare
    if (contractData.contractType === 'partTime') {
      return `
      <style>
        .c * { box-sizing: border-box; }
        .c {
          font-family: Georgia, 'Times New Roman', serif;
          font-size: 9.5pt;
          line-height: 1.6;
          color: #1a1a1a;
        }
        .c .header {
          border-bottom: 3px solid #1e3a5f;
          padding-bottom: 10px;
          margin-bottom: 14px;
          display: table;
          width: 100%;
        }
        .c .header-left { display: table-cell; vertical-align: middle; width: 60px; }
        .c .header-right { display: table-cell; vertical-align: middle; text-align: right; }
        .c .header-right .company { font-size: 16pt; font-weight: 700; color: #1e3a5f; letter-spacing: 1px; }
        .c .header-right .tagline { font-size: 7.5pt; color: #888; font-style: italic; margin-top: 2px; }
        .c h1 {
          text-align: center;
          font-size: 15pt;
          font-weight: 700;
          color: #1e3a5f;
          margin: 0 0 6px 0;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        .c .subtitle { text-align: center; font-size: 8pt; color: #777; margin-bottom: 12px; }
        .c h2 {
          font-size: 9.5pt;
          font-weight: 700;
          color: #1e3a5f;
          margin: 14px 0 4px 0;
          padding: 3px 0 3px 8px;
          border-left: 3px solid #f97316;
          background: #f7f8fa;
        }
        .c p { margin: 4px 0; }
        .c ul { margin: 4px 0; padding-left: 22px; list-style-type: disc; }
        .c li { margin-bottom: 2px; }
        .c .parties { margin: 10px 0; }
        .c .party {
          border: 1px solid #e0e0e0;
          border-radius: 4px;
          padding: 8px 12px;
          margin: 8px 0;
          background: #fcfcfc;
        }
        .c .party-label {
          font-size: 7pt;
          text-transform: uppercase;
          letter-spacing: 1.5px;
          color: #f97316;
          font-weight: 700;
          margin-bottom: 4px;
          display: block;
        }
        .c .fl { display: block; margin: 2px 0; font-size: 9pt; }
        .c .fl strong { color: #555; font-weight: 600; }
        .c .sig {
          margin-top: 24px;
          border-top: 2px solid #1e3a5f;
          padding-top: 14px;
        }
        .c .sig-line { border-top: 1px solid #444; width: 200px; display: inline-block; margin-bottom: 2px; }
        .c .dt-line { border-bottom: 1px solid #444; width: 200px; display: inline-block; margin: 0 5px; }
        .c table { width: 100%; margin-top: 10px; }
        .c td { width: 50%; vertical-align: top; padding-top: 3px; }
        .c .sig-lbl { font-size: 7.5pt; color: #666; }
      </style>
      <div class="c">
        ${draftBadge}
        <div class="header">
          <div class="header-left">
            <img src="${dogLogo}" alt="CleverDog" style="height: 44px; width: auto;" />
          </div>
          <div class="header-right">
            <div class="company">CleverDog</div>
            <div class="tagline">Professionell hundomsorg i Staffanstorp</div>
          </div>
        </div>

        <h1>Avtal om deltid hunddagis</h1>
        <p class="subtitle">Avtal mellan hunddagis och hundägare</p>

        <div class="parties">
          <div class="party">
            <span class="party-label">Hunddagis</span>
            ${provider}
            <span class="fl"><strong>E-post:</strong> info@cleverdog.se</span>
          </div>
          <div class="party">
            <span class="party-label">Hundägare</span>
            <span class="fl"><strong>Namn:</strong> ${contractData.customerName || '______________________________'}</span>
            <span class="fl"><strong>Personnummer:</strong> ${contractData.personalNumber || '______________________________'}</span>
            <span class="fl"><strong>Adress:</strong> ${contractData.customerAddress ? contractData.customerAddress + (contractData.customerCity ? ', ' + contractData.customerCity : '') : '______________________________'}</span>
            <span class="fl"><strong>Telefon:</strong> ${contractData.customerPhone || '______________________________'}</span>
            <span class="fl"><strong>E-post:</strong> ${contractData.customerEmail || '______________________________'}</span>
          </div>
        </div>

        <p>${fixed ? 'Avtalet gäller den hund eller de hundar som anges nedan.' : 'Avtalet gäller nedanstående hund.'}</p>

        <div class="s">
          <h2>1. Uppgifter om hunden</h2>
          <div class="party">
            <span class="fl"><strong>Hundens namn:</strong> ${contractData.dogName || ''}</span>
            <span class="fl"><strong>Ras:</strong> ${contractData.dogBreed || ''} &nbsp;&nbsp; <strong>Kön:</strong> ${contractData.dogGender || ''}</span>
            <span class="fl"><strong>Födelsedatum:</strong> ${contractData.dogBirthDate || ''} &nbsp;&nbsp; <strong>Chipnummer:</strong> ${contractData.chipNumber || ''}</span>
            <span class="fl"><strong>Försäkringsbolag:</strong> ${contractData.dogInsuranceCompany || ''} &nbsp;&nbsp; <strong>Nr:</strong> ${contractData.dogInsuranceNumber || ''}</span>
          </div>
        </div>

        <div class="s">
          <h2>2. Avtalets omfattning</h2>
          <p>Hunddagiset åtar sig att tillhandahålla tillsyn, omsorg, rastning och aktivering av hunden ${contractData.daysPerWeek} dagar i veckan, i en trygg och säker miljö, i enlighet med gällande lagstiftning samt Jordbruksverkets föreskrifter.</p>
          <p>Hunden vistas i box tillsammans med andra hundar eller enskilt beroende på behov, temperament och hälsotillstånd.</p>
        </div>

        <div class="s">
          <h2>3. Hundägarens ansvar</h2>
          <p>Hundägaren ansvarar för att:</p>
          <ul>
            <li>Lämna korrekta och fullständiga uppgifter om hundens hälsa och beteende</li>
            <li>Informera om sjukdom, medicinering, löp eller andra förändringar</li>
            <li>Säkerställa att hunden är försäkrad under hela avtalstiden</li>
          </ul>
          <p>Hundar med aggressivt eller olämpligt beteende kan nekas plats.</p>
        </div>

        <div class="s">
          <h2>4. Vaccinationer</h2>
          <p>För att hunden ska kunna vistas på hunddagiset krävs att den är fullt vaccinerad enligt gällande rekommendationer.</p>
          <p>Obligatoriska vaccinationer är:</p>
          <ul>
            <li>Valpsjuka (CDV)</li>
            <li>Hepatit (HCC)</li>
            <li>Parvovirus (CPV)</li>
            <li>Kennelhosta</li>
            <li>Leptospiros</li>
            <li>Rabies</li>
          </ul>
          <p>Hundägaren ansvarar för att samtliga vaccinationer är giltiga och uppdaterade under hela avtalstiden. Hunddagiset har rätt att begära giltigt vaccinationsintyg.</p>
          <p>Hund som inte uppfyller vaccinationskraven kan nekas plats utan rätt till reducering eller återbetalning av avgift.</p>
        </div>

        <div class="s">
          <h2>5. Hunddagisets ansvar</h2>
          <p>Hunddagiset ansvarar för:</p>
          <ul>
            <li>Daglig tillsyn och omsorg</li>
            <li>Professionell och trygg hantering av hundarna</li>
            <li>Rutiner för hygien, säkerhet och djurvälfärd</li>
          </ul>
          <p>Vid sjukdom eller olycka har hunddagiset rätt att kontakta veterinär. Samtliga kostnader belastar hundägaren.</p>
        </div>

        <div class="s">
          <h2>6. Öppettider, hämtning och förseningsavgift</h2>
          <p>Hunddagisets ordinarie öppettider är:</p>
          <ul>
            <li>Måndag–torsdag: till kl. 18.00</li>
            <li>Fredag: till kl. 17.00</li>
          </ul>
          <p>Hunden ska hämtas senast vid angiven stängningstid.</p>
          <p>Vid försenad hämtning debiteras 200 SEK per påbörjad timme.</p>
          <p>Hämtning kan ske upp till en timme efter stängning, dock senast kl. 19.00.</p>
          <p>Om hunden inte hämtas senast kl. 19.00 övergår vistelsen automatiskt till hundpensionat, och hundägaren debiteras extra enligt gällande prislista för hundpensionat.</p>
        </div>

        <div class="s">
          <h2>7. Röda dagar och helgdagar</h2>
          <p>Hunddagiset är stängt på samtliga röda dagar och helgdagar enligt svensk kalender.</p>
          ${holidayException}
          <p>Dagen före röd dag är hunddagiset öppet till kl. 14.00.</p>
          <p>Hämtning ska ske senast vid denna tid. Försenad hämtning debiteras enligt gällande villkor.</p>
        </div>

        <div class="s">
          <h2>8. Semester</h2>
          <p>Hunddagiset har 28 dagars semester per år.</p>
          <p>Under semestertiden sker ingen reducering eller återbetalning av månadsavgiften.</p>
          <p>Avgiften avser en reserverad plats på hunddagiset och gäller oavsett faktisk närvaro.</p>
        </div>

        <div class="s">
          <h2>9. Löp</h2>
          <p>Om en tik börjar löpa och samtliga boxar avsedda för löptikar redan är upptagna, kan hunden inte tas emot på hunddagiset under löpperioden. Hunden ska då stanna hemma tills löpet är avslutat.</p>
          <p>Ingen reducering eller återbetalning av avgiften sker under denna period.</p>
        </div>

        <div class="s">
          <h2>10. Betalning</h2>
          <p>${fixed ? 'Månadsavgift totalt för de hundar som anges i avtalet:' : 'Avgift enligt överenskommet abonnemang:'} ${contractData.price ? contractData.price + ' SEK/månad' : '__________ SEK/månad'}.</p>
          ${onboardingPayment}
          <p>Betalning sker månadsvis enligt faktura.</p>
          <p>Vid utebliven betalning kan platsen sägas upp med omedelbar verkan.</p>
        </div>

        <div class="s">
          ${fixed ? fixedPeriod : `<h2>11. Uppsägning</h2>
          <p>Uppsägningstiden är en (1) kalendermånad och räknas från nästkommande månadsskifte, oavsett vilket datum uppsägningen lämnas in.</p>
          <p>Exempel:</p>
          <ul>
            <li>Om uppsägning sker 15 januari 2026, gäller platsen och avgiften till och med 1 mars 2026.</li>
            <li>Om uppsägning sker 1 januari 2026, gäller platsen och avgiften till och med 1 mars 2026.</li>
          </ul>
          <p>Under uppsägningstiden debiteras full avgift oavsett faktisk närvaro.</p>`}
        </div>

        <div class="s">
          <h2>12. Ansvarsbegränsning</h2>
          <p>Hunddagiset ansvarar inte för skador, sjukdom eller olyckor som uppstår till följd av hundens eget beteende, ålder eller hälsotillstånd, såvida inte grov vårdslöshet föreligger.</p>
        </div>

        <div class="sig">
          <p style="font-size: 8pt; color: #777; margin-bottom: 6px;">Genom underskrift bekräftar parterna att de tagit del av och godkänner ovanstående villkor.</p>
          <p>Ort och datum: <span class="dt-line"></span></p>
          <table style="margin-top: 24px;">
            <tr>
              <td>
                <div class="sig-line"></div>
                <p class="sig-lbl">Hundägare</p>
                <p style="margin-top: 6px; font-size: 8.5pt;">${contractData.customerName || '_________________________'}</p>
              </td>
              <td>
                <div class="sig-line"></div>
                <p class="sig-lbl">${fixed && !contractData.useExistingProvider ? (contractData.providerName || 'Hunddagis') : 'CleverDog'}</p>
                ${fixed && !contractData.useExistingProvider && contractData.providerSigner ? `<p>${contractData.providerSigner}</p>` : ''}
                <p style="margin-top: 6px; font-size: 8.5pt;">_________________________</p>
              </td>
            </tr>
          </table>
        </div>
      </div>
      `;
    }

    // Other contract types use the same professional design
    const contractTitle = contractData.contractType === 'boarding' ? 'Hundpensionat' :
      contractData.contractType === 'socialWalk' ? 'Social Promenad' : 'Enkeldagis';

    let contractHTML = `
      <style>
        .c * { box-sizing: border-box; }
        .c {
          font-family: Georgia, 'Times New Roman', serif;
          font-size: 9.5pt;
          line-height: 1.6;
          color: #1a1a1a;
        }
        .c .header {
          border-bottom: 3px solid #1e3a5f;
          padding-bottom: 10px;
          margin-bottom: 14px;
          display: table;
          width: 100%;
        }
        .c .header-left { display: table-cell; vertical-align: middle; width: 60px; }
        .c .header-right { display: table-cell; vertical-align: middle; text-align: right; }
        .c .header-right .company { font-size: 16pt; font-weight: 700; color: #1e3a5f; letter-spacing: 1px; }
        .c .header-right .tagline { font-size: 7.5pt; color: #888; font-style: italic; margin-top: 2px; }
        .c h1 {
          text-align: center;
          font-size: 15pt;
          font-weight: 700;
          color: #1e3a5f;
          margin: 0 0 6px 0;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        .c .subtitle { text-align: center; font-size: 8pt; color: #777; margin-bottom: 12px; }
        .c h2 {
          font-size: 9.5pt;
          font-weight: 700;
          color: #1e3a5f;
          margin: 14px 0 4px 0;
          padding: 3px 0 3px 8px;
          border-left: 3px solid #f97316;
          background: #f7f8fa;
        }
        .c p { margin: 4px 0; }
        .c ol, .c ul { margin: 4px 0; padding-left: 22px; }
        .c ul { list-style-type: disc; }
        .c li { margin-bottom: 2px; }
        .c .party {
          border: 1px solid #e0e0e0;
          border-radius: 4px;
          padding: 8px 12px;
          margin: 8px 0;
          background: #fcfcfc;
        }
        .c .party-label {
          font-size: 7pt;
          text-transform: uppercase;
          letter-spacing: 1.5px;
          color: #f97316;
          font-weight: 700;
          margin-bottom: 4px;
          display: block;
        }
        .c .fl { display: block; margin: 2px 0; font-size: 9pt; }
        .c .fl strong { color: #555; font-weight: 600; }
        .c .sig {
          margin-top: 24px;
          border-top: 2px solid #1e3a5f;
          padding-top: 14px;
        }
        .c .sig-line { border-top: 1px solid #444; width: 200px; display: inline-block; margin-bottom: 2px; }
        .c .dt-line { border-bottom: 1px solid #444; width: 200px; display: inline-block; margin: 0 5px; }
        .c table { width: 100%; margin-top: 10px; }
        .c td { width: 50%; vertical-align: top; padding-top: 3px; }
        .c .sig-lbl { font-size: 7.5pt; color: #666; }
      </style>
      <div class="c">
        <div class="header">
          <div class="header-left">
            <img src="${dogLogo}" alt="CleverDog" style="height: 44px; width: auto;" />
          </div>
          <div class="header-right">
            <div class="company">CleverDog</div>
            <div class="tagline">Professionell hundomsorg i Staffanstorp</div>
          </div>
        </div>

        <h1>Avtal om ${contractTitle}</h1>
        <p class="subtitle">Ingånget den ${today}</p>

        <div class="party">
          <span class="party-label">Hunddagis</span>
          <span class="fl"><strong>Företag:</strong> CleverDog, företrätt av Alicja Wekwert</span>
          <span class="fl"><strong>Org.nr:</strong> 20020922-5325</span>
          <span class="fl"><strong>Adress:</strong> ${CURRENT_VISIT_ADDRESS}</span>
          <span class="fl"><strong>E-post:</strong> info@cleverdog.se</span>
        </div>

        <div class="party">
          <span class="party-label">Hundägare ("Ägaren")</span>
          <span class="fl"><strong>Namn:</strong> ${contractData.customerName}</span>
          <span class="fl"><strong>Personnummer:</strong> ${contractData.personalNumber}</span>
          <span class="fl"><strong>Adress:</strong> ${contractData.customerAddress}, ${contractData.customerCity}</span>
        </div>

        <div class="party">
          <span class="party-label">Hund</span>
          <span class="fl"><strong>Namn:</strong> ${contractData.dogName} &nbsp;&nbsp; <strong>Ras:</strong> ${contractData.dogBreed} &nbsp;&nbsp; <strong>Ålder:</strong> ${contractData.dogAge} år</span>
          <span class="fl"><strong>Kön:</strong> ${contractData.dogGender || ''} &nbsp;&nbsp; <strong>Födelsedatum:</strong> ${contractData.dogBirthDate || ''}</span>
          <span class="fl"><strong>Chipnummer:</strong> ${contractData.chipNumber} &nbsp;&nbsp; <strong>Försäkring:</strong> ${contractData.dogInsuranceCompany || ''} / ${contractData.dogInsuranceNumber || ''}</span>
        </div>

        <div class="s">
          <h2>§1 Avtalets föremål</h2>
          <ol>
            ${contractData.contractType === 'boarding' ? `
            <li>Hunddagiset åtar sig att ta hand om Ägarens hund under perioden ${formatDate(contractData.startDate)} till ${formatDate(contractData.endDate)} och tillhandahålla:
              <ul>
                <li>boende och övernattning,</li>
                <li>socialisering med andra hundar,</li>
                <li>grundläggande lydnadsträning,</li>
                <li>lek och fysisk aktivitet,</li>
                <li>utfodring (enligt överenskommelse med Ägaren),</li>
                <li>säkerhet och tillsyn dygnet runt.</li>
              </ul>
            </li>
            <li>Ägaren åtar sig att lämna och hämta hunden enligt överenskomna tider.</li>
            ` : contractData.contractType === 'singleDay' ? `
            <li>Hunddagiset åtar sig att ta hand om Ägarens hund enstaka dag och tillhandahålla:
              <ul>
                <li>socialisering med andra hundar,</li>
                <li>grundläggande lydnadsträning,</li>
                <li>lek och fysisk aktivitet,</li>
                <li>utfodring (enligt överenskommelse med Ägaren),</li>
                <li>säkerhet och tillsyn.</li>
              </ul>
            </li>
            <li>Omsorgen erbjuds på vardagar mellan kl. 7:00 och 18:00 (17* Fredag).</li>
            <li>Ägaren åtar sig att lämna och hämta hunden i tid.</li>
            ` : `
            <li>Hunddagiset åtar sig att ta hand om Ägarens hund under sociala promenader och tillhandahålla:
              <ul>
                <li>socialisering med andra hundar,</li>
                <li>fysisk aktivitet och stimulans,</li>
                <li>säkerhet och tillsyn under promenaden.</li>
              </ul>
            </li>
            <li>De sociala promenaderna sker på schemalagda tider enligt överenskommelse.</li>
            `}
          </ol>
        </div>

        <div class="s">
          <h2>§2 Ägarens ansvar</h2>
          <ol>
            <li>Ägaren intygar att hunden är frisk, har aktuella vaccinationer och inte uppvisar aggressivt beteende.</li>
            <li>Ägaren förbinder sig att tillhandahålla:
              <ul>
                ${contractData.contractType === 'boarding' ? `
                <li>hundens hälsobok,</li>
                <li>tillräckligt med foder för vistelsen,</li>
                <li>mediciner om sådana behövs,</li>
                <li>koppel och halsband/sele.</li>
                ` : contractData.contractType === 'socialWalk' ? `
                <li>koppel och halsband/sele,</li>
                <li>information om hundens särskilda behov.</li>
                ` : `
                <li>hundens hälsobok,</li>
                <li>foder (om särskild diet krävs),</li>
                <li>koppel och halsband/sele.</li>
                `}
              </ul>
            </li>
            <li>Ägaren är fullt ansvarig för eventuella skador orsakade av hunden.</li>
          </ol>
        </div>

        <div class="s">
          <h2>§3 Avgifter</h2>
          <ol>
            ${contractData.contractType === 'boarding' ? `
            <li>Kostnaden för hundpensionat är ${contractData.price}kr totalt för hela vistelsen och ska betalas i samband med lämning av hunden.</li>
            <li>Vid avbokning mindre än 7 dagar före vistelsen debiteras 50% av priset.</li>
            ` : contractData.contractType === 'singleDay' ? `
            <li>Kostnaden för enstaka dag är 350kr per dag och ska betalas i förväg.</li>
            <li>Vid avbokning mindre än 7 dagar före dagen återbetalas inte avgiften.</li>
            ` : `
            <li>Kostnaden för sociala promenader är ${contractData.price}kr per gång och ska betalas i förväg.</li>
            <li>Vid avbokning mindre än 24 timmar före promenaden återbetalas inte avgiften.</li>
            `}
          </ol>
        </div>

        <div class="s">
          <h2>§4 Ansvar</h2>
          <ol>
            <li>Hunddagiset förbinder sig att se till hundens säkerhet, men ansvarar inte för skador som uppstår vid naturliga interaktioner mellan hundar.</li>
            <li>Vid akut sjukdom hos hunden försöker Hunddagiset kontakta Ägaren. Om kontakt inte är möjlig har Hunddagiset rätt att anlita en veterinär på Ägarens bekostnad.</li>
          </ol>
        </div>

        <div class="s">
          <h2>§5 Avtalstid och uppsägning</h2>
          <ol>
            ${contractData.contractType === 'singleDay' ? `
            <li>Avtalet gäller för den ${formatDate(contractData.startDate)}.</li>
            <li>Vid avbokning mindre än 7 dagar före dagen återbetalas inte avgiften.</li>
            ` : `
            <li>Avtalet gäller från ${formatDate(contractData.startDate)} till ${formatDate(contractData.endDate)}.</li>
            <li>Vardera parten kan säga upp avtalet med en uppsägningstid på 7 dagar.</li>
            `}
            <li>Hunddagiset har rätt att omedelbart säga upp avtalet vid aggressivt beteende hos hunden eller om Ägaren bryter mot reglerna.</li>
          </ol>
        </div>

        <div class="s">
          <h2>§6 Slutbestämmelser</h2>
          <ol>
            <li>För frågor som inte regleras i detta avtal gäller bestämmelserna i svensk lag.</li>
            <li>Avtalet upprättas i två likalydande exemplar, ett för vardera part.</li>
          </ol>
        </div>

        <div class="sig">
          <p style="font-size: 8pt; color: #777; margin-bottom: 6px;">Genom underskrift bekräftar parterna att de tagit del av och godkänner ovanstående villkor.</p>
          <p>Ort och datum: <span class="dt-line"></span></p>
          <table style="margin-top: 24px;">
            <tr>
              <td>
                <div class="sig-line"></div>
                <p class="sig-lbl">CleverDog, Alicja Wekwert</p>
                <p style="margin-top: 6px; font-size: 8.5pt;">Verksamhetsägare</p>
              </td>
              <td>
                <div class="sig-line"></div>
                <p class="sig-lbl">${contractData.customerName}</p>
                <p style="margin-top: 6px; font-size: 8.5pt;">Hundägare</p>
              </td>
            </tr>
          </table>
        </div>
      </div>
    `;

    return contractHTML;
  };

  const generatePDF = () => {
    if (isFixedDaycare(contractData) && (
      !contractData.onboardingStart || !contractData.endDate ||
      contractData.onboardingStart > contractData.endDate ||
      !/^\d+(?:[,.]\d{1,2})?$/.test(contractData.price) ||
      !/^\d+(?:[,.]\d{1,2})?$/.test(contractData.onboardingFee || '')
    )) {
      window.alert('Ange månadspris, engångsavgift och giltiga datum för inskolning och avtalsslut.');
      return;
    }
    const contractHTML = generateContractHTML();

    const element = document.createElement('div');
    element.innerHTML = contractHTML;
    element.style.width = '180mm';
    document.body.appendChild(element);

    const options = {
      margin: [10, 15, 10, 15],
      filename: `contract-${contractData.contractType}-${contractData.dogName}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true
      },
      jsPDF: {
        unit: 'mm',
        format: 'a4',
        orientation: 'portrait',
        compress: true
      },
      pagebreak: {
        avoid: ['.s', '.pb', '.sig']
      }
    };

    html2pdf().from(element).set(options).save().then(() => {
      document.body.removeChild(element);
    });
  };

  if (isSettingPassword) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="max-w-md w-full p-6 bg-white rounded-lg shadow-lg">
          <div className="flex justify-center mb-8">
            <FaLock className="text-4xl text-primary" />
          </div>
          <h2 className="text-2xl font-bold text-center text-gray-800 mb-6">
            Välkommen till CleverDog Admin
          </h2>
          <p className="text-center text-gray-600 mb-4 text-sm">
            Ange ditt önskade lösenord för att aktivera ditt konto
          </p>

          {passwordError && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
              <span className="block sm:inline">{passwordError}</span>
            </div>
          )}

          <form onSubmit={handleSetPassword}>
            <div className="mb-4">
              <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-1">Nytt lösenord</label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                required
                disabled={isSettingPasswordLoading}
                placeholder="••••••••"
                minLength={8}
              />
            </div>

            <div className="mb-6">
              <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700 mb-1">Bekräfta lösenord</label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                required
                disabled={isSettingPasswordLoading}
                placeholder="••••••••"
                minLength={8}
              />
            </div>

            <button
              type="submit"
              className="w-full bg-primary text-white py-2 px-4 rounded-md hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-colors"
              disabled={isSettingPasswordLoading}
            >
              {isSettingPasswordLoading ? 'Sparar...' : 'Spara lösenord och logga in'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    if (false && isSettingPassword) {
      return (
        <div className="flex items-center justify-center min-h-screen bg-gray-100">
          <div className="max-w-md w-full p-6 bg-white rounded-lg shadow-lg">
            <div className="flex justify-center mb-8">
              <FaLock className="text-4xl text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-center text-gray-800 mb-6">
              Välkommen till CleverDog Admin
            </h2>
            <p className="text-center text-gray-600 mb-4 text-sm">
              Ange ditt önskade lösenord för att aktivera ditt konto
            </p>

            {passwordError && (
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
                <span className="block sm:inline">{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleSetPassword}>
              <div className="mb-4">
                <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-1">Nytt lösenord</label>
                <input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                  required
                  disabled={isSettingPasswordLoading}
                  placeholder="••••••••"
                  minLength={8}
                />
              </div>

              <div className="mb-6">
                <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700 mb-1">Bekräfta lösenord</label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                  required
                  disabled={isSettingPasswordLoading}
                  placeholder="••••••••"
                  minLength={8}
                />
              </div>

              <button
                type="submit"
                className="w-full bg-primary text-white py-2 px-4 rounded-md hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-colors"
                disabled={isSettingPasswordLoading}
              >
                {isSettingPasswordLoading ? 'Sparar...' : 'Spara lösenord och logga in'}
              </button>
            </form>
          </div>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="max-w-md w-full p-6 bg-white rounded-lg shadow-lg">
          <div className="flex justify-center mb-8">
            <FaLock className="text-4xl text-primary" />
          </div>
          <h2 className="text-2xl font-bold text-center text-gray-800 mb-6">
            CleverDog Admin
          </h2>
          <p className="text-center text-gray-600 mb-4 text-sm">
            Logga in med din e-postadress och lösenord
          </p>

          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
              <span className="block sm:inline">{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="mb-4">
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">E-postadress</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                required
                disabled={isLoading}
                placeholder="din@epost.se"
              />
            </div>

            <div className="mb-6">
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">Lösenord</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                required
                disabled={isLoading}
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-primary text-white py-2 px-4 rounded-md hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-opacity-50 transition-colors"
              disabled={isLoading}
            >
              {isLoading ? 'Loggar in...' : 'Logga in'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const manager = userRole === 'admin' || userRole === 'platschef';

  const goToAdmin = (view: AdminView, subTab?: StaffanstorpSubTab) => {
    if (subTab) setStaffanstorpSubTab(subTab);
    if (view === 'applications' || view === 'booking-requests' || view === 'other-requests') setSelectedApplication(null);
    setCurrentView(view);
    window.scrollTo(0, 0);
  };

  const requestCounts = badges.requests;
  const bookingPending = requestCounts?.boarding != null && requestCounts.portal != null
    ? requestCounts.boarding + requestCounts.portal : null;
  const totalPending = requestCounts?.daycare != null && requestCounts.other != null && bookingPending !== null
    ? requestCounts.daycare + bookingPending + requestCounts.other : null;

  const requestTabs = [
    { id: 'daycare', title: 'Dagis', view: 'applications', pending: requestCounts?.daycare },
    { id: 'boarding', title: 'Pensionat och enstaka', view: 'booking-requests', pending: bookingPending },
    { id: 'other', title: 'Övrigt', view: 'other-requests', pending: requestCounts?.other },
  ] as const;

  const renderDashboard = () => {
    type Item = { label: string; detail?: string; view: AdminView; subTab?: StaffanstorpSubTab; count?: number; countLabel?: string };
    type Group = { title: string; items: Item[] };
    const groups: Group[] = [
      { title: 'Daglig drift', items: [
        { label: 'Hundar', detail: dogsStatus === 'ready' ? `${dogs.length} registrerade` : 'Hundregistret', view: 'dogs' },
        { label: 'Meddelanden', detail: 'Samtal med kunder', view: 'admin-messages', count: badges.unreadMessages || undefined, countLabel: 'olästa' },
        { label: 'Möten', detail: 'Kundmöten och besök', view: 'meetings' },
      ] },
      { title: 'Planering', items: [
        { label: 'Veckoschema', detail: 'Dagis: heltid, deltid och dagstotaler', view: 'staffanstorp-hub', subTab: 'daycare-week' },
        { label: 'Boxplanering', detail: 'Fördela hundar i boxar', view: 'staffanstorp-hub', subTab: 'planning' },
        { label: 'Intern kalender', detail: 'Veckovy och planeringshistorik', view: 'staffanstorp-hub', subTab: 'calendar' },
        { label: 'Pensionat', detail: 'Pågående och kommande vistelser i admin', view: 'staffanstorp-hub', subTab: 'boarding' },
        ...(manager ? [
          { label: 'Google · Kalendrar', detail: 'Visa pensionat och hunddagis i Google Kalender', view: 'staffanstorp-hub', subTab: 'google-boarding' } as const,
        ] : []),
      ] },
      ...(manager ? [{ title: 'Kunder och förfrågningar', items: [
        { label: 'Kunder', detail: 'Konton, hundar och kundportal', view: 'customers' },
        { label: 'Förfrågningar', detail: 'Dagis, pensionat, enstaka dagar och övrigt', view: 'applications', count: totalPending || undefined },
        ...(userRole === 'admin' ? [{ label: 'Kontrakt', detail: 'Skapa dagiskontrakt som PDF', view: 'contracts' } as const] : []),
      ] } satisfies Group] : []),
      { title: 'Personal', items: manager ? [
        { label: 'Personalschema', view: 'staff-schedules' },
        { label: 'Frånvaro', view: 'staff-absences' },
        { label: 'Schemalagda timmar', view: 'staff-hours' },
      ] : [{ label: 'Mitt schema', view: 'my-schedule' }] },
    ];
    const secondaryGroups: Group[] = manager ? [
      { title: 'Ekonomi och statistik', items: [
        { label: 'Ekonomi', detail: 'Månadskostnad per kund', view: 'economy' },
        { label: 'Kundstatistik', view: 'customer-stats' },
        ...(userRole === 'admin' ? [{ label: 'Statistik och inkomst', view: 'statistics' } as const] : []),
      ] },
      { title: 'Inställningar och regler', items: [
        { label: 'Inställningar', detail: 'Boxar och ytor', view: 'settings' },
        { label: 'Stängda dagar', detail: 'Helgdagar och egna stängningar', view: 'closures' },
        { label: 'Kapacitet', detail: 'Gränser för antal hundar per dag', view: 'capacity' },
      ] },
    ] : [];
    const renderGroup = (group: Group) => (
      <section key={group.title} aria-label={group.title} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <h2 className="border-b border-gray-100 bg-slate-50 px-4 py-3 text-base font-semibold text-slate-900">{group.title}</h2>
        <ul className="divide-y divide-gray-100">
          {group.items.map(item => (
            <li key={item.subTab ?? item.view}>
              <button type="button" onClick={() => goToAdmin(item.view, item.subTab)}
                className="flex min-h-[3rem] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{item.label}</span>
                  {item.detail && <span className="mt-0.5 block text-xs text-slate-600">{item.detail}</span>}
                </span>
                {item.count != null && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">{item.count} {item.countLabel ?? 'väntar'}</span>}
                <span aria-hidden="true" className="text-lg text-slate-500">›</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

    return (
      <div className="space-y-5">
        <section aria-labelledby="admin-work-title" className="rounded-xl border border-blue-100 bg-blue-50 p-4">
          <h2 id="admin-work-title" className="mb-3 text-lg font-bold text-slate-900">Att göra</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button type="button" onClick={() => goToAdmin('today')} className="rounded-lg border border-blue-200 bg-white p-3 text-left hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
              <strong className="block">Dagens in- och utcheckning</strong>
              <span className="text-sm text-slate-600">{badges.attendance
                ? `${badges.attendance.here} på plats · ${badges.attendance.left} utcheckade`
                : 'Öppna dagens lista'}</span>
            </button>
            {manager && (
              <div className="rounded-lg border border-blue-200 bg-white p-3">
                <strong className="block">Förfrågningar att hantera</strong>
                <div className="mt-1 flex flex-wrap gap-1">
                  {requestTabs.map(item => (
                    <button key={item.id} type="button" onClick={() => goToAdmin(item.view)}
                      className="rounded border border-slate-200 px-2 py-1.5 text-sm text-slate-700 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                      {item.title}{item.pending != null && ` · ${item.pending}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {manager && badges.nextMeeting && (
              <button type="button" onClick={() => goToAdmin('meetings')} className="rounded-lg border border-blue-200 bg-white p-3 text-left hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                <strong className="block">Nästa bokade möte</strong>
                <span className="text-sm text-slate-600">{formatPlanningDate(badges.nextMeeting.date)} kl. {formatTime(badges.nextMeeting.time)}{badges.nextMeeting.dog_name && ` · ${badges.nextMeeting.dog_name}`}</span>
              </button>
            )}
          </div>
        </section>
        <div className="grid items-start gap-4 lg:grid-cols-2">{groups.map(renderGroup)}</div>
        {secondaryGroups.length > 0 && (
          <details className="rounded-xl border border-gray-200 bg-white p-3">
            <summary className="cursor-pointer rounded text-sm font-semibold text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Fler verktyg: ekonomi, statistik och inställningar</summary>
            <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">{secondaryGroups.map(renderGroup)}</div>
          </details>
        )}
      </div>
    );
  };

  const renderContracts = () => (
    <div className="space-y-3 sm:space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 mb-4 sm:mb-6">
        <h2 className="text-lg sm:text-xl font-bold text-gray-900">Kontrakt</h2>
        <button
          onClick={() => setContractData({
            customerName: '',
            customerAddress: '',
            customerCity: '',
            personalNumber: '',
            customerPhone: '',
            customerEmail: '',
            dogName: '',
            dogBreed: '',
            dogAge: '',
            chipNumber: '',
            dogGender: '',
            dogBirthDate: '',
            dogInsuranceCompany: '',
            dogInsuranceNumber: '',
            startDate: new Date().toISOString().split('T')[0],
            endDate: new Date(Date.now() + 6 * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            price: '',
            contractType: 'daycare',
            daysPerWeek: ''
          })}
          className="bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors text-sm sm:text-base w-full sm:w-auto"
        >
          Nytt kontrakt
        </button>
      </div>

      {contracts.length > 0 && (
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6 mb-4 sm:mb-6">
          <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Befintliga kontrakt</h3>
          <div className="space-y-2">
            {contracts.map((contract, index) => (
              <div key={index} className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-0 p-3 border-b">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm sm:text-base truncate">{contract.customerName} - {contract.dogName}</p>
                  <p className="text-xs sm:text-sm text-gray-600 truncate">{contract.contractType} | {contract.startDate} - {contract.endDate}</p>
                </div>
                <button className="text-primary hover:text-primary-dark text-sm sm:text-base whitespace-nowrap">Visa</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
        <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Skapa nytt kontrakt</h3>
        {renderContractForm()}
      </div>
    </div>
  );

  const getDogById = (id?: string) => {
    if (!id) return null;
    return dogs.find(dog => dog.id === id) || null;
  };


  // Helper function to filter dogs by search query
  const filterBySearch = (dogsList: Dog[], searchQuery: string) => {
    if (!searchQuery.trim()) return dogsList;
    const query = searchQuery.toLowerCase();
    return dogsList.filter(dog =>
      dog.name.toLowerCase().includes(query) ||
      dog.owner.toLowerCase().includes(query)
    );
  };


  // Helper function to get search value
  const getSearchValue = (category: string) => {
    return planningSearch[category] || '';
  };

  // Helper function to set search value
  const setSearchValue = (category: string, value: string) => {
    setPlanningSearch(prev => ({
      ...prev,
      [category]: value
    }));
  };

  // Component to render a category of dogs with search
  const renderDogCategory = (
    title: string,
    dogs: Dog[],
    searchKey: string,
    icon: string,
    bgColor: string,
    borderColor: string,
    badgeColor: string
  ) => {
    const searchQuery = getSearchValue(searchKey);
    const filteredDogs = filterBySearch(dogs, searchQuery);
    const isCollapsed = collapsedCategories[searchKey] ?? false;

    // Hide category if no dogs and no active search
    if (dogs.length === 0 && !searchQuery.trim()) return null;

    const toggleCollapse = () => {
      setCollapsedCategories(prev => ({
        ...prev,
        [searchKey]: !prev[searchKey]
      }));
    };

    return (
      <div className={`bg-gradient-to-br ${bgColor} rounded-xl shadow-lg border-2 ${borderColor}`}>
        <div
          className="flex items-center justify-between p-4 cursor-pointer hover:bg-opacity-80 transition-colors"
          onClick={toggleCollapse}
        >
          <div className="flex items-center gap-2">
            <span className="text-xl">{icon}</span>
            <h3 className="text-lg font-bold text-gray-800">{title}</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className={`${badgeColor} text-sm font-semibold px-3 py-1 rounded-full`}>
              {filteredDogs.length}
            </span>
            <svg
              className={`w-5 h-5 text-gray-600 transition-transform ${isCollapsed ? '' : 'transform rotate-180'}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>

        {!isCollapsed && (
          <div className="px-4 pb-4">
            {/* Search input */}
            <div className="mb-4">
              <input
                type="text"
                placeholder={`Sök ${title.toLowerCase()}...`}
                value={getSearchValue(searchKey)}
                onChange={(e) => setSearchValue(searchKey, e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              />
            </div>

            {/* Dogs list - no scroll, just space-y */}
            <div className="space-y-2">
              {filteredDogs.map(dog => (
                <div
                  key={dog.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, dog)}
                  onDragEnd={handleDragEnd}
                  className="p-3 rounded-lg cursor-move hover:shadow-md transition-all duration-200 bg-white text-gray-800 relative group border border-gray-200 hover:border-primary hover:bg-gray-50"
                  title="Dra för att flytta"
                >
                  <button
                    onClick={(e) => handleInfoClick(e, dog)}
                    onMouseDown={(e) => e.stopPropagation()}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    className="absolute top-2 right-2 text-gray-400 hover:text-primary z-30 transition-colors"
                    title="Visa info"
                  >
                    <FaInfoCircle className="text-sm" />
                  </button>
                  <div className="flex items-center gap-2 mb-1 pr-6">
                    <span className="text-lg">🐕</span>
                    <div className="font-semibold text-sm truncate">{dog.name}</div>
                  </div>
                  <div className="text-xs text-gray-600 truncate">👤 {dog.owner}</div>
                </div>
              ))}
              {filteredDogs.length === 0 && dogs.length > 0 && (
                <div className="text-center py-4 text-gray-400 text-sm">
                  <p>Inga hundar matchar sökningen</p>
                </div>
              )}
              {dogs.length === 0 && (
                <div className="text-center py-4 text-gray-400 text-sm">
                  <p>Inga hundar i denna kategori</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderPlanning = (planning: Cage[]) => {
    // Get dogs on active boarding for this date
    const getBoardingDogs = () => {
      const activeBoardingRecords = boardingRecords.filter(record => {
        return !record.isArchived &&
          record.startDate <= currentPlanningDate &&
          record.endDate >= currentPlanningDate;
      });

      const boardingDogIds = activeBoardingRecords.map(record => record.dogId);
      const boardingDogs = dogs.filter(dog => boardingDogIds.includes(dog.id));

      // Exclude dogs already assigned to cages
      const assignedDogIds = planning.flatMap(cage => cage.dogs || []);
      return boardingDogs.filter(dog => !assignedDogIds.includes(dog.id));
    };

    const getAvailableDogs = () => {
      // Get all dog IDs that are already in cages or in boarding
      const assignedDogIds = planning.flatMap(cage => cage.dogs || []);
      const boardingDogIds = getBoardingDogs().map(dog => dog.id);

      // Exclude assigned and boarding dogs
      return dogs.filter(dog =>
        dog.isActive !== false &&
        !assignedDogIds.includes(dog.id) &&
        !boardingDogIds.includes(dog.id)
      );
    };

    // Categorize available dogs (exclude boarding-only dogs from regular planning)
    const categorizeDogs = (dogsList: Dog[]) => {
      // Filter out boarding-only dogs from regular planning categories
      const nonBoardingDogs = dogsList.filter(dog => dog.type !== 'boarding');
      return {
        fulltime: nonBoardingDogs.filter(dog => dog.type === 'fulltime'),
        parttime3: nonBoardingDogs.filter(dog => dog.type === 'parttime-3'),
        parttime2: nonBoardingDogs.filter(dog => dog.type === 'parttime-2'),
        singleDay: nonBoardingDogs.filter(dog => dog.type === 'singleDay' || !dog.type)
      };
    };

    const boardingDogs = getBoardingDogs();
    const availableDogs = getAvailableDogs();
    const categorizedDogs = categorizeDogs(availableDogs);

    // Count planned dogs
    const plannedDogsCount = new Set(planning.flatMap(cage => cage.dogs ?? [])).size;

    const formatDateDisplay = (date: string) =>
      formatPlanningDate(date, { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' });
    const navigateDate = (days: number) => {
      if (!planningBusy.current) setCurrentPlanningDate(date => shiftPlanningDate(date, days));
    };
    const navigateWeek = (direction: 'prev' | 'next') => navigateDate(direction === 'next' ? 7 : -7);
    const isToday = currentPlanningDate === todayLocalIso();

    return (
      <div className="space-y-3 sm:space-y-6">
        {/* Date Selector and Reset Button */}
        <div className="bg-white rounded-xl shadow-md p-4 sm:p-6 border border-gray-200">
          {/* Top Row: Date Input and Display */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 mb-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <label className="text-sm sm:text-base font-semibold text-gray-700 whitespace-nowrap">Datum:</label>
              <input
                aria-label="Planeringsdatum"
                type="date"
                value={currentPlanningDate}
                disabled={planningSaving}
                onChange={(e) => { if (e.target.value) setCurrentPlanningDate(e.target.value); }}
                className="flex-1 sm:flex-none px-3 sm:px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-800 text-sm sm:text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              />
            </div>

            {/* Date Display with Today Badge */}
            <div className="flex items-center gap-2">
              <span className="text-lg sm:text-xl font-bold text-primary">
                {formatDateDisplay(currentPlanningDate)}
              </span>
              {isToday && (
                <span className="px-3 py-1 bg-primary text-white text-xs sm:text-sm font-semibold rounded-full">
                  Idag
                </span>
              )}
            </div>

            {/* Planned Dogs Counter */}
            <div className="flex items-center gap-2 bg-blue-50 border-2 border-blue-300 rounded-lg px-4 py-2">
              <span className="text-sm sm:text-base font-semibold text-gray-700">Boxplacerade hundar:</span>
              <span className="text-xl sm:text-2xl font-bold text-blue-700">{planningReady ? plannedDogsCount : '–'}</span>
            </div>
          </div>

          {/* Bottom Row: Navigation and Action Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Date Navigation */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                disabled={planningSaving}
                onClick={() => navigateWeek('prev')}
                className="px-3 sm:px-4 py-2 bg-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-300 transition-colors"
                title="Föregående vecka"
              >
                <span className="hidden sm:inline">← Vecka</span>
                <span className="sm:hidden">← V</span>
              </button>
              <button
                disabled={planningSaving}
                onClick={() => navigateDate(-1)}
                className="px-3 sm:px-4 py-2 bg-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-300 transition-colors"
                title="Föregående dag"
              >
                ←
              </button>
              <button
                disabled={planningSaving}
                onClick={() => setCurrentPlanningDate(todayLocalIso())}
                className={`px-3 sm:px-4 py-2 rounded-lg transition-colors text-sm ${isToday ? 'bg-primary text-white' : 'bg-blue-100 text-blue-700 hover:bg-blue-200'}`}
                title="Gå till idag"
              >
                Idag
              </button>
              <button
                disabled={planningSaving}
                onClick={() => navigateDate(1)}
                className="px-3 sm:px-4 py-2 bg-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-300 transition-colors"
                title="Nästa dag"
              >
                →
              </button>
              <button
                disabled={planningSaving}
                onClick={() => navigateWeek('next')}
                className="px-3 sm:px-4 py-2 bg-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-300 transition-colors"
                title="Nästa vecka"
              >
                <span className="hidden sm:inline">Vecka →</span>
                <span className="sm:hidden">V →</span>
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                disabled={!planningReady || planningSaving}
                onClick={() => setIsCopyModalOpen(true)}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-blue-500 text-white text-sm rounded-lg hover:bg-blue-600 transition-colors shadow-sm"
              >
                <FaCopy className="text-sm" />
                <span className="hidden sm:inline">Kopiera planering</span>
                <span className="sm:hidden">Kopiera</span>
              </button>
              <button
                disabled={!planningReady || planningSaving}
                onClick={() => resetCages()}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-red-500 text-white text-sm rounded-lg hover:bg-red-600 transition-colors shadow-sm"
              >
                <FaTrash className="text-sm" />
                <span className="hidden sm:inline">Återställ burar</span>
                <span className="sm:hidden">Återställ</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-6">
          {/* Left Column: Dogs Lists - Categorized */}
          <div className="lg:col-span-1 space-y-3 max-h-[calc(100vh-200px)] sm:max-h-[calc(100vh-250px)] overflow-y-auto pr-2">
            {/* Fulltime */}
            {renderDogCategory(
              'Heltid',
              categorizedDogs.fulltime,
              'fulltime',
              '🕐',
              'from-blue-50 to-blue-100',
              'border-blue-300',
              'bg-blue-500 text-white'
            )}

            {/* Parttime 3 days */}
            {renderDogCategory(
              'Deltid 3 dagar',
              categorizedDogs.parttime3,
              'parttime3',
              '📅',
              'from-yellow-50 to-yellow-100',
              'border-yellow-300',
              'bg-yellow-500 text-white'
            )}

            {/* Parttime 2 days */}
            {renderDogCategory(
              'Deltid 2 dagar',
              categorizedDogs.parttime2,
              'parttime2',
              '📆',
              'from-purple-50 to-purple-100',
              'border-purple-300',
              'bg-purple-500 text-white'
            )}

            {/* Single Day */}
            {renderDogCategory(
              'Enstaka dag',
              categorizedDogs.singleDay,
              'singleDay',
              '📝',
              'from-green-50 to-green-100',
              'border-green-300',
              'bg-green-500 text-white'
            )}

            {/* Dogs on Active Boarding */}
            {boardingDogs.length > 0 && (() => {
              const boardingSearchKey = `staffanstorp_boarding`;
              const isCollapsed = collapsedCategories[boardingSearchKey] ?? false;
              const toggleCollapse = () => {
                setCollapsedCategories(prev => ({
                  ...prev,
                  [boardingSearchKey]: !prev[boardingSearchKey]
                }));
              };

              return (
                <div className={`bg-gradient-to-br from-orange-50 to-orange-100 rounded-xl shadow-lg border-2 border-orange-300`}>
                  <div
                    className="flex items-center justify-between p-4 cursor-pointer hover:bg-opacity-80 transition-colors"
                    onClick={toggleCollapse}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🏨</span>
                      <h3 className="text-lg font-bold text-gray-800">Hundpensionat</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="bg-orange-500 text-white text-sm font-semibold px-3 py-1 rounded-full">
                        {filterBySearch(boardingDogs, getSearchValue('boarding')).length}
                      </span>
                      <svg
                        className={`w-5 h-5 text-gray-600 transition-transform ${isCollapsed ? '' : 'transform rotate-180'}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="px-4 pb-4">
                      {/* Search input */}
                      <div className="mb-4">
                        <input
                          type="text"
                          placeholder="Sök hundpensionat..."
                          value={getSearchValue('boarding')}
                          onChange={(e) => setSearchValue('boarding', e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                        />
                      </div>

                      {/* Dogs list */}
                      <div className="space-y-2">
                        {filterBySearch(boardingDogs, getSearchValue('boarding')).map(dog => {
                          const boardingRecord = boardingRecords.find(r => r.dogId === dog.id);
                          return (
                            <div
                              key={dog.id}
                              draggable
                              onDragStart={(e) => handleDragStart(e, dog)}
                              onDragEnd={handleDragEnd}
                              className="p-3 rounded-lg cursor-move hover:shadow-md transition-all duration-200 bg-white text-gray-800 relative group border border-orange-300 hover:border-orange-500 hover:bg-orange-50"
                              title="Dra för att flytta"
                            >
                              <button
                                onClick={(e) => handleInfoClick(e, dog)}
                                onMouseDown={(e) => e.stopPropagation()}
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                }}
                                className="absolute top-2 right-2 text-gray-400 hover:text-primary z-30 transition-colors"
                                title="Visa info"
                              >
                                <FaInfoCircle className="text-sm" />
                              </button>
                              <div className="flex items-center gap-2 mb-1 pr-6">
                                <span className="text-lg">🏨</span>
                                <div className="font-semibold text-sm truncate">{dog.name}</div>
                              </div>
                              <div className="text-xs text-gray-600 truncate mb-1">👤 {dog.owner}</div>
                              {boardingRecord && (
                                <div className="text-xs text-orange-700 font-semibold truncate">
                                  {new Date(boardingRecord.startDate).toLocaleDateString('sv-SE')} - {new Date(boardingRecord.endDate).toLocaleDateString('sv-SE')}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {filterBySearch(boardingDogs, getSearchValue('boarding')).length === 0 && boardingDogs.length > 0 && (
                          <div className="text-center py-4 text-gray-400 text-sm">
                            <p>Inga hundar matchar sökningen</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Cages and Free Areas */}
          <div className="lg:col-span-2">
            <h3 className="text-lg sm:text-xl font-bold text-gray-800 mb-3 sm:mb-5">Burar och ytor</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {planning.map(cage => {
                const cageDogs = (cage.dogs || []).map(id => getDogById(id)).filter(Boolean) as Dog[];
                return (
                  <div
                    key={cage.id}
                    onDragOver={handleDragOver}
                    onDrop={() => handleDrop(cage.id)}
                    className={`min-h-36 p-4 rounded-xl border-2 transition-all duration-200 ${cage.type === 'cage'
                      ? cageDogs.length > 0
                        ? 'border-blue-500 bg-gradient-to-br from-blue-50 to-blue-100 shadow-md'
                        : 'border-dashed border-blue-300 bg-blue-50/50 hover:bg-blue-50 hover:border-blue-400'
                      : cageDogs.length > 0
                        ? 'border-green-500 bg-gradient-to-br from-green-50 to-green-100 shadow-md'
                        : 'border-dashed border-green-300 bg-green-50/50 hover:bg-green-50 hover:border-green-400'
                      }`}
                  >
                    <div className={`flex items-center justify-between mb-3 ${cage.type === 'cage' ? 'text-blue-700' : 'text-green-700'
                      }`}>
                      <div className="flex items-center gap-1.5">
                        <span className="text-lg">{cage.type === 'cage' ? '🏠' : '🏞️'}</span>
                        <span className="text-sm font-bold">{cage.name}</span>
                      </div>
                      {cageDogs.length > 0 && (
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cage.type === 'cage'
                          ? 'bg-blue-500 text-white'
                          : 'bg-green-500 text-white'
                          }`}>
                          {cageDogs.length}
                        </span>
                      )}
                    </div>
                    {cageDogs.length > 0 ? (
                      <div className="space-y-2">
                        {cageDogs.map(dog => {
                          // Check if dog is on active boarding for this date
                          const isOnBoarding = boardingRecords.some(record =>
                            record.dogId === dog.id &&
                            !record.isArchived &&
                            record.startDate <= currentPlanningDate &&
                            record.endDate >= currentPlanningDate
                          );

                          return (
                            <div
                              key={dog.id}
                              draggable
                              onDragStart={(e) => handleDragStart(e, dog)}
                              onDragEnd={handleDragEnd}
                              className={`p-2.5 rounded-lg bg-gray-100 text-gray-800 relative cursor-move hover:shadow-lg transition-all duration-200 border-2 border-transparent hover:border-primary/30 group`}
                              title="Dra för att flytta"
                            >
                              <button
                                onClick={(e) => handleInfoClick(e, dog)}
                                onMouseDown={(e) => e.stopPropagation()}
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                }}
                                className="absolute top-1.5 left-1.5 text-xs bg-blue-600 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-blue-700 opacity-0 group-hover:opacity-100 transition-opacity z-30 shadow-sm"
                                title="Visa info"
                              >
                                <FaInfoCircle className="text-xs" />
                              </button>
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-base">🐕</span>
                                <div className="font-bold text-sm">{dog.name}</div>
                                {isOnBoarding && (
                                  <span className="text-xs bg-orange-500 text-white px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                                    <span>🏨</span>
                                    <span>Pensionat</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-gray-600 ml-5">{dog.owner}</div>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  removeDogFromCage(cage.id, dog.id);
                                }}
                                onMouseDown={(e) => e.stopPropagation()}
                                className="absolute top-1.5 right-1.5 text-xs bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-red-700 opacity-0 group-hover:opacity-100 transition-opacity z-20 shadow-sm"
                                title="Ta bort"
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center text-gray-400 text-xs py-4">
                        <span className="text-center">
                          <div className="text-2xl mb-1">📭</div>
                          <div>Tom</div>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPlanningStaffanstorp = () => (
    <div className="space-y-3 sm:space-y-6">
      <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4 sm:mb-6">Boxplanering</h2>
        <div role="status" className="mb-3 text-sm text-gray-700">
          {planningLoadError ? <>
            {planningLoadError}{' '}
            <button type="button" className="underline" onClick={() => setPlanningReload(i => i + 1)}>Försök igen</button>
          </> : !planningReady ? 'Läser planeringen…' : planningSaving ? 'Sparar planeringen…' : planningSaveMessage}
        </div>
        {dogsStatus === 'error' && <p role="alert" className="mb-3 text-sm text-red-700">
          Hundregistret kunde inte läsas.{' '}
          <button type="button" className="underline" onClick={() => setDogsRetry(i => i + 1)}>Läs in hundregistret igen</button>
        </p>}
        <p className="mb-3 text-sm text-gray-600">Boxplacerade hundar visar boxplaceringar, inte vilka hundar som är bokade att komma.</p>
        {renderPlanning(planningReady ? planningStaffanstorp : [])}
      </div>
    </div>
  );

  const renderBoarding = () => {
    const locationRecords = boardingRecords;

    // Filter records based on current filter
    const filteredRecords = locationRecords.filter(record => {
      if (boardingFilter === 'current') return !record.isArchived;
      if (boardingFilter === 'archived') return record.isArchived;
      if (boardingFilter === 'future') return new Date(record.startDate) > new Date();
      if (boardingFilter === 'ongoing') {
        const today = new Date().toISOString().split('T')[0];
        return record.startDate <= today && record.endDate >= today;
      }
      return true; // 'all'
    });

    // For 'all' view, categorize records
    const categorizedRecords = categorizeBoardingRecords(locationRecords);

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">
            Hundpensionat ({filteredRecords.length})
          </h2>
          <button
            onClick={() => openBoardingModal()}
            className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors text-sm sm:text-base w-full sm:w-auto"
          >
            <FaPlus className="mr-2" /> Lägg till pensionat
          </button>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-4 border border-gray-200">
          <div className="flex flex-col sm:flex-row flex-wrap gap-3 sm:gap-4 items-start sm:items-center">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label className="text-xs sm:text-sm font-medium text-gray-700 whitespace-nowrap">Visa:</label>
              <select
                value={boardingFilter}
                onChange={(e) => setBoardingFilter(e.target.value as 'all' | 'current' | 'archived' | 'future' | 'ongoing')}
                className="flex-1 sm:flex-none px-2 sm:px-3 py-1.5 sm:py-1 border border-gray-300 rounded-md text-xs sm:text-sm"
              >
                <option value="all">Alla</option>
                <option value="future">Framtida</option>
                <option value="ongoing">Pågående</option>
                <option value="archived">Arkiverade</option>
              </select>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label className="text-xs sm:text-sm font-medium text-gray-700 whitespace-nowrap">År:</label>
              <select
                value={boardingYearFilter}
                onChange={(e) => setBoardingYearFilter(e.target.value)}
                className="flex-1 sm:flex-none px-2 sm:px-3 py-1.5 sm:py-1 border border-gray-300 rounded-md text-xs sm:text-sm"
              >
                {Array.from({ length: 5 }, (_, i) => {
                  const year = new Date().getFullYear() - i;
                  return (
                    <option key={year} value={year.toString()}>
                      {year}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        </div>

        {boardingFilter === 'all' ? (
          // Show categorized view for 'all'
          <div className="space-y-4 sm:space-y-8">
            {/* Ongoing Records */}
            {categorizedRecords.ongoing.length > 0 && (
              <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
                <h3 className="text-base sm:text-lg font-bold text-blue-700 mb-3 sm:mb-4 border-b border-blue-200 pb-2">
                  ⏳ Pågående registreringar ({categorizedRecords.ongoing.length})
                </h3>
                {renderRecordsByMonth(categorizedRecords.ongoing)}
              </div>
            )}

            {/* Future Records */}
            {categorizedRecords.future.length > 0 && (
              <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
                <h3 className="text-base sm:text-lg font-bold text-green-700 mb-3 sm:mb-4 border-b border-green-200 pb-2">
                  🔮 Framtida registreringar ({categorizedRecords.future.length})
                </h3>
                {renderRecordsByMonth(categorizedRecords.future)}
              </div>
            )}

            {/* Archived Records */}
            {categorizedRecords.archived.length > 0 && (
              <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
                <h3 className="text-base sm:text-lg font-bold text-gray-600 mb-3 sm:mb-4 border-b border-gray-200 pb-2">
                  📦 Arkiverade registreringar ({categorizedRecords.archived.length})
                </h3>
                {renderRecordsByMonth(categorizedRecords.archived)}
              </div>
            )}

            {categorizedRecords.future.length === 0 && categorizedRecords.ongoing.length === 0 && categorizedRecords.archived.length === 0 && (
              <div className="bg-white rounded-lg shadow-lg p-6 sm:p-12 text-center">
                <FaDog className="text-4xl sm:text-6xl mx-auto mb-4 text-gray-300" />
                <p className="text-sm sm:text-base text-gray-500 mb-4">Inga pensionatsregistreringar än</p>
                <button
                  onClick={() => openBoardingModal()}
                  className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors mx-auto text-sm sm:text-base"
                >
                  <FaPlus className="mr-2" /> Lägg till första registreringen
                </button>
              </div>
            )}
          </div>
        ) : (
          // Show filtered view for specific categories
          filteredRecords.length === 0 ? (
            <div className="bg-white rounded-lg shadow-lg p-6 sm:p-12 text-center">
              <FaDog className="text-4xl sm:text-6xl mx-auto mb-4 text-gray-300" />
              <p className="text-sm sm:text-base text-gray-500 mb-4">
                {boardingFilter === 'archived' ? 'Inga arkiverade registreringar' :
                  boardingFilter === 'future' ? 'Inga framtida registreringar' :
                    boardingFilter === 'ongoing' ? 'Inga pågående registreringar' :
                      'Inga pensionatsregistreringar än'}
              </p>
              {boardingFilter !== 'archived' && (
                <button
                  onClick={() => openBoardingModal()}
                  className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors mx-auto text-sm sm:text-base"
                >
                  <FaPlus className="mr-2" /> Lägg till första registreringen
                </button>
              )}
            </div>
          ) : (
            renderRecordsByMonth(filteredRecords)
          )
        )}
      </div>
    );
  };

  const renderRecordsByMonth = (records: BoardingRecord[]) => {
    const recordsByMonth = getBoardingRecordsByMonth(records, boardingYearFilter);
    const sortedMonths = Object.keys(recordsByMonth).sort((a, b) => b.localeCompare(a));

    return (
      <div className="space-y-4 sm:space-y-6">
        {sortedMonths.map(monthKey => (
          <div key={monthKey} className="bg-gray-50 rounded-lg p-3 sm:p-4">
            <h4 className="text-sm sm:text-md font-semibold text-gray-800 mb-2 sm:mb-3">
              {getMonthName(monthKey)} {boardingYearFilter}
              <span className="text-xs sm:text-sm font-normal text-gray-500 ml-2">
                ({recordsByMonth[monthKey].length} registreringar)
              </span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {recordsByMonth[monthKey].map((record) => {
                const dog = dogs.find(d => d.id === record.dogId);
                const isPast = new Date(record.endDate) < new Date();
                const isFuture = new Date(record.startDate) > new Date();
                const isOngoing = new Date(record.startDate) <= new Date() && new Date(record.endDate) >= new Date();

                return (
                  <div
                    key={record.id}
                    className={`p-3 sm:p-4 rounded-lg border-l-4 ${isPast
                      ? 'border-gray-400 bg-gray-50'
                      : isFuture
                        ? 'border-green-400 bg-green-50'
                        : isOngoing
                          ? 'border-blue-400 bg-blue-50'
                          : 'border-primary bg-white'
                      }`}
                  >
                    <div className="flex justify-between items-start mb-2 sm:mb-3">
                      <div className="flex-1 min-w-0">
                        <div className={`font-bold text-base sm:text-lg ${isPast ? 'text-gray-600' :
                          isFuture ? 'text-green-800' :
                            isOngoing ? 'text-blue-800' :
                              'text-gray-900'
                          }`}>
                          {record.dogName}
                        </div>
                        {dog && (
                          <div className={`px-2 py-1 rounded text-xs font-semibold bg-gray-100 text-gray-800 inline-block mt-1`}>
                            {dog.type === 'fulltime' ? 'Heltid' :
                              dog.type === 'parttime-3' ? 'Deltid 3 dagar' :
                                dog.type === 'parttime-2' ? 'Deltid 2 dagar' :
                                  dog.type === 'singleDay' ? 'Enstaka dag' :
                                    dog.type === 'boarding' ? 'Hundpensionat' : 'Dagis'}
                          </div>
                        )}
                        <div className="text-xs text-gray-500 mt-1">
                          {isPast && '(Passerad)'}
                          {isFuture && '(Framtida)'}
                          {isOngoing && '(Pågående)'}
                        </div>
                      </div>
                      <div className="flex gap-2 ml-2">
                        <button
                          onClick={() => openBoardingModal(record)}
                          className="text-gray-600 hover:text-blue-600 text-sm sm:text-base"
                          title="Redigera"
                        >
                          <FaEdit />
                        </button>
                        <button
                          onClick={() => deleteBoardingRecord(record.id)}
                          className="text-gray-600 hover:text-red-600 text-sm sm:text-base"
                          title="Ta bort"
                        >
                          <FaTrash />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1 text-xs sm:text-sm">
                      <p><strong>Från:</strong> {new Date(record.startDate).toLocaleDateString('sv-SE')}</p>
                      <p><strong>Till:</strong> {new Date(record.endDate).toLocaleDateString('sv-SE')}</p>
                      <p><strong>Antal dagar:</strong> {Math.ceil((new Date(record.endDate).getTime() - new Date(record.startDate).getTime()) / (1000 * 60 * 60 * 24))}</p>
                      {dog && (
                        <>
                          <p><strong>Ägare:</strong> {dog.owner}</p>
                          <p><strong>Telefon:</strong> {dog.phone || '-'}</p>
                        </>
                      )}
                      {record.notes && (
                        <p className="text-gray-600 italic break-words">{record.notes}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderCalendar = () => {
    const locationHistory = planningHistory;

    const weekDates = planningWeekDates(currentPlanningDate);
    const dayNames = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];

    const navigateWeek = (direction: 'prev' | 'next') =>
      setCurrentPlanningDate(date => shiftPlanningDate(date, direction === 'next' ? 7 : -7));

    const getDogsForDate = (date: string) => {
      const dogsForDate: Dog[] = [];

      // Get dogs from planning (cages) - includes all dogs that are planned for this date
      const dayData = locationHistory.find(p => p.date === date);
      if (dayData) {
        const allDogs = dayData.cages.flatMap(cage => cage.dogs || []);
        const plannedDogs = allDogs.map(dogId => dogs.find(d => d.id === dogId)).filter(Boolean) as Dog[];
        dogsForDate.push(...plannedDogs);
      }

      // Get boarding dogs for this date
      const boardingDogsForDate = boardingRecords
        .filter(record => {
          return !record.isArchived &&
            record.startDate <= date &&
            record.endDate >= date;
        })
        .map(record => {
          // Find the dog by dogId or dogName
          const dog = dogs.find(d => d.id === record.dogId || d.name === record.dogName);
          return dog;
        })
        .filter((dog): dog is Dog => dog !== undefined);

      // Add boarding dogs that aren't already in the list
      boardingDogsForDate.forEach(boardingDog => {
        if (!dogsForDate.find(d => d.id === boardingDog.id)) {
          dogsForDate.push(boardingDog);
        }
      });

      return dogsForDate;
    };

    const getMeetingsForDate = (date: string) => {
      return meetings.filter(m => m.date === date);
    };

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">
            Intern kalender
          </h2>
          <div className="flex items-center gap-2 sm:gap-4 w-full sm:w-auto">
            <button
              onClick={() => navigateWeek('prev')}
              className="flex-1 sm:flex-none px-2 sm:px-3 py-1.5 sm:py-1 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 text-xs sm:text-sm"
            >
              <span className="hidden sm:inline">← Föregående vecka</span>
              <span className="sm:hidden">← V</span>
            </button>
            <span className="text-xs sm:text-sm text-gray-600 whitespace-nowrap">
              Vecka {planningWeekNumber(currentPlanningDate)}
            </span>
            <button
              onClick={() => navigateWeek('next')}
              className="flex-1 sm:flex-none px-2 sm:px-3 py-1.5 sm:py-1 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 text-xs sm:text-sm"
            >
              <span className="hidden sm:inline">Nästa vecka →</span>
              <span className="sm:hidden">V →</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6 overflow-x-auto">
          <div className="grid grid-cols-7 gap-2 sm:gap-4 min-w-[700px] sm:min-w-0">
            {weekDates.map((date, index) => {
              const dayDogs = getDogsForDate(date);
              const dayMeetings = getMeetingsForDate(date);
              const dayData = locationHistory.find(p => p.date === date);
              const isToday = date === new Date().toISOString().split('T')[0];
              const isPast = new Date(date) < new Date();

              return (
                <div
                  key={date}
                  className={`border rounded-lg p-2 sm:p-3 ${isToday ? 'border-blue-500 bg-blue-50' :
                    isPast ? 'border-gray-300 bg-gray-50' :
                      'border-gray-200 bg-white'
                    }`}
                >
                  <div className="text-center mb-1 sm:mb-2">
                    <div className="text-xs sm:text-sm font-medium text-gray-600">
                      {dayNames[index]}
                    </div>
                    <div className={`text-base sm:text-lg font-bold ${isToday ? 'text-blue-700' :
                      isPast ? 'text-gray-500' :
                        'text-gray-900'
                      }`}>
                      {new Date(date).getDate()}
                    </div>
                  </div>

                  <div className="space-y-0.5 sm:space-y-1">
                    {dayDogs.length > 0 ? (
                      dayDogs.map((dog, dogIndex) => {
                        if (!dog) return null;

                        // Check if dog is in boarding for this date
                        const isBoarding = boardingRecords.some(record =>
                          !record.isArchived &&
                          record.startDate <= date &&
                          record.endDate >= date &&
                          (record.dogId === dog.id || record.dogName === dog.name)
                        );

                        // Check if dog is planned (in cages)
                        const isPlanned = dayData?.cages.some((cage: Cage) =>
                          cage.dogs?.includes(dog.id)
                        );

                        const badge = isBoarding && !isPlanned ? '🏨' : '';

                        return (
                          <div
                            key={dogIndex}
                            className={`text-xs p-0.5 sm:p-1 rounded flex items-center gap-1 bg-gray-100 text-gray-800 truncate`}
                            title={
                              isBoarding && !isPlanned
                                ? 'Hundpensionat'
                                : dog.type === 'singleDay'
                                  ? 'Enstaka dag'
                                  : ''
                            }
                          >
                            {badge && <span>{badge}</span>}
                            <span className="truncate">{dog?.name}</span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-xs text-gray-400 text-center">
                        Inga hundar
                      </div>
                    )}

                    {/* Meetings */}
                    {dayMeetings.length > 0 && (
                      <div className="mt-1 sm:mt-2 pt-1 sm:pt-2 border-t border-gray-300">
                        {dayMeetings.map((meeting, meetingIndex) => (
                          <div
                            key={meetingIndex}
                            className="text-xs p-0.5 sm:p-1 rounded bg-orange-100 text-orange-800 mb-0.5 sm:mb-1 flex items-center gap-1 truncate"
                            title={`Möte: ${meeting.name}${meeting.dogName ? ` - ${meeting.dogName}` : ''} kl. ${formatTime(meeting.time)}`}
                          >
                            <span>📅</span>
                            <span className="font-medium">{formatTime(meeting.time)}</span>
                            <span className="truncate">{meeting.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-1 sm:mt-2 text-center">
                    <button
                      onClick={() => {
                        setCurrentPlanningDate(date);
                        setCurrentView('planning-staffanstorp');
                      }}
                      className="text-xs text-blue-600 hover:text-blue-800 underline"
                    >
                      Planera
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Planning History */}
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Planeringshistorik</h3>
          {locationHistory.length === 0 ? (
            <p className="text-gray-500 text-center py-8">Ingen planeringshistorik än</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {locationHistory
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                .map((planning) => {
                  const totalDogs = planning.cages.reduce((sum, cage) => sum + (cage.dogs?.length || 0), 0);
                  return (
                    <div key={planning.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                      <div>
                        <div className="font-medium">
                          {new Date(planning.date).toLocaleDateString('sv-SE')}
                        </div>
                        <div className="text-sm text-gray-600">
                          {totalDogs} hundar planerade
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setCurrentPlanningDate(planning.date);
                          setCurrentView('planning-staffanstorp');
                        }}
                        className="px-3 py-1 bg-blue-600 text-white text-sm rounded-md hover:bg-blue-700"
                      >
                        Visa planering
                      </button>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBoardingStaffanstorp = () => renderBoarding();

  const renderCalendarStaffanstorp = () => renderCalendar();

  // Single Staffanstorp hub that surfaces planning, calendar and pensionat
  // behind sub-tabs so the dashboard stays uncluttered.
  const renderStaffanstorpHub = () => (
    <div className="space-y-4">
      <div className="flex bg-white rounded-2xl shadow p-1 gap-1 overflow-x-auto">
        {([
          ['planning', 'Boxplanering'],
          ['daycare-week', 'Veckoschema'],
          ['calendar', 'Intern kalender'],
          ['boarding', 'Pensionat'],
          ...(manager ? [['google-boarding', 'Google · Kalendrar']] as const : []),
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStaffanstorpSubTab(key)}
            className={`flex-1 whitespace-nowrap px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              staffanstorpSubTab === key
                ? 'bg-primary text-white'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div>
        {staffanstorpSubTab === 'planning' && renderPlanningStaffanstorp()}
        {staffanstorpSubTab === 'daycare-week' && (currentUser?.id || !supabase) && (
          <DaycareWeekTab key={currentUser?.id ?? 'local'} storageScope={currentUser?.id ?? 'local'} canEdit={manager}
            registeredDogs={manager ? dogs.flatMap(d => d.isActive !== false &&
              (d.type === 'fulltime' || d.type === 'parttime-2' || d.type === 'parttime-3')
              ? [{ id: d.id, name: d.name, plan: d.type }] : []) : []}
          />
        )}
        {staffanstorpSubTab === 'calendar' && renderCalendarStaffanstorp()}
        {staffanstorpSubTab === 'boarding' && renderBoardingStaffanstorp()}
        {staffanstorpSubTab === 'google-boarding' && manager && <BoardingGoogleCalendar />}
      </div>
    </div>
  );

  const renderStatistics = () => {
    const stats = getStatistics();
    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
    const months = [
      { value: 1, name: 'Januari' }, { value: 2, name: 'Februari' }, { value: 3, name: 'Mars' },
      { value: 4, name: 'April' }, { value: 5, name: 'Maj' }, { value: 6, name: 'Juni' },
      { value: 7, name: 'Juli' }, { value: 8, name: 'Augusti' }, { value: 9, name: 'September' },
      { value: 10, name: 'Oktober' }, { value: 11, name: 'November' }, { value: 12, name: 'December' }
    ];

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">Statistik & Inkomst</h2>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-lg shadow-md p-3 sm:p-6">
          <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-3 sm:mb-4 flex items-center">
            <FaFilter className="mr-2 text-blue-500" />
            Filtrera statistik
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-3 sm:mb-4">
            {/* Location Filter */}
            {/* Period Filter */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Period</label>
              <select
                value={statisticsFilter.period}
                onChange={(e) => setStatisticsFilter(prev => ({ ...prev, period: e.target.value as any }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Alla perioder</option>
                <option value="year">Per år</option>
                <option value="month">Per månad</option>
              </select>
            </div>

            {/* Year Filter */}
            {statisticsFilter.period !== 'all' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">År</label>
                <select
                  value={statisticsFilter.year || currentYear}
                  onChange={(e) => setStatisticsFilter(prev => ({ ...prev, year: parseInt(e.target.value) }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {years.map(year => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Month Filter */}
            {statisticsFilter.period === 'month' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Månad</label>
                <select
                  value={statisticsFilter.month || 1}
                  onChange={(e) => setStatisticsFilter(prev => ({ ...prev, month: parseInt(e.target.value) }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {months.map(month => (
                    <option key={month.value} value={month.value}>{month.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Additional Filters */}
          <div className="border-t pt-3 sm:pt-4 mt-3 sm:mt-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={statisticsFilter.includeActive}
                  onChange={(e) => setStatisticsFilter(prev => ({ ...prev, includeActive: e.target.checked }))}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <span className="text-xs sm:text-sm text-gray-700">Aktiva hundar</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={statisticsFilter.includeInactive}
                  onChange={(e) => setStatisticsFilter(prev => ({ ...prev, includeInactive: e.target.checked }))}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <span className="text-xs sm:text-sm text-gray-700">Inaktiva hundar</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={statisticsFilter.includeBoarding}
                  onChange={(e) => setStatisticsFilter(prev => ({ ...prev, includeBoarding: e.target.checked }))}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <span className="text-xs sm:text-sm text-gray-700">Hundpensionat</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={statisticsFilter.includeSingleDays}
                  onChange={(e) => setStatisticsFilter(prev => ({ ...prev, includeSingleDays: e.target.checked }))}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <span className="text-xs sm:text-sm text-gray-700">Enstaka dagar</span>
              </label>
            </div>
          </div>
        </div>

        {/* Statistics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          {/* Total Dogs */}
          <div className="bg-white rounded-lg shadow-md p-4 sm:p-6 border-l-4 border-blue-500">
            <div className="flex items-center">
              <FaDog className="text-blue-500 text-xl sm:text-2xl mr-2 sm:mr-3" />
              <div>
                <p className="text-xs sm:text-sm font-medium text-gray-600">Totalt antal hundar</p>
                <p className="text-xl sm:text-2xl font-bold text-gray-900">{stats.totalDogs}</p>
              </div>
            </div>
          </div>

        </div>

        {/* Expected Income */}
        <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-lg shadow-md p-4 sm:p-6 border-2 border-green-200">
          <h3 className="text-lg sm:text-xl font-bold text-gray-900 mb-4 sm:mb-6 flex items-center">
            <FaChartBar className="mr-2 text-green-600" />
            Förväntad inkomst
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
            {/* Without VAT */}
            <div className="bg-white rounded-lg p-4 sm:p-5 border-2 border-gray-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs sm:text-sm font-medium text-gray-600">Exklusive moms (25%)</span>
                <span className="text-xs bg-gray-100 text-gray-700 px-2 py-1 rounded">Exkl. moms</span>
              </div>
              <div className="text-2xl sm:text-4xl font-bold text-gray-800 mb-1">
                {Math.round(stats.totalIncomeWithoutVAT).toLocaleString()} SEK
              </div>
              <div className="text-xs text-gray-500 mt-2">
                Moms: {Math.round(stats.totalIncomeWithVAT - stats.totalIncomeWithoutVAT).toLocaleString()} SEK
              </div>
            </div>

            {/* With VAT */}
            <div className="bg-white rounded-lg p-4 sm:p-5 border-2 border-green-300">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs sm:text-sm font-medium text-gray-600">Inklusive moms (25%)</span>
                <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Inkl. moms</span>
              </div>
              <div className="text-2xl sm:text-4xl font-bold text-green-600 mb-1">
                {Math.round(stats.totalIncomeWithVAT).toLocaleString()} SEK
              </div>
              <div className="text-xs text-gray-500 mt-2">
                Utan moms: {Math.round(stats.totalIncomeWithoutVAT).toLocaleString()} SEK
              </div>
            </div>
          </div>

          {/* Warning if dogs are missing type */}
          {dogs.some(dog => !dog.type && dog.isActive !== false) && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
              <p className="text-sm text-yellow-800">
                <strong>OBS:</strong> Vissa aktiva hundar saknar typ (heltid/deltid).
                Dessa räknas inte med i inkomsten. Redigera hundarna och lägg till typ för korrekt beräkning.
              </p>
            </div>
          )}
        </div>

        {/* Income Statistics Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Income by Category */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
              <FaChartBar className="mr-2 text-purple-500" />
              Inkomst per kategori
            </h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center p-4 bg-blue-50 rounded-lg border-l-4 border-blue-500">
                <div>
                  <span className="text-sm font-medium text-gray-700 block">Hunddagis</span>
                  <span className="text-xs text-gray-500">Månadskonstanter</span>
                </div>
                <span className="text-xl font-bold text-blue-600">{Math.round(stats.incomeByCategory.daycare).toLocaleString()} SEK</span>
              </div>
              <div className="flex justify-between items-center p-4 bg-orange-50 rounded-lg border-l-4 border-orange-500">
                <div>
                  <span className="text-sm font-medium text-gray-700 block">Hundpensionat</span>
                  <span className="text-xs text-gray-500">Per dygn</span>
                </div>
                <span className="text-xl font-bold text-orange-600">{Math.round(stats.incomeByCategory.boarding).toLocaleString()} SEK</span>
              </div>
              <div className="flex justify-between items-center p-4 bg-green-50 rounded-lg border-l-4 border-green-500">
                <div>
                  <span className="text-sm font-medium text-gray-700 block">Enstaka dagar</span>
                  <span className="text-xs text-gray-500">Per tillfälle</span>
                </div>
                <span className="text-xl font-bold text-green-600">{Math.round(stats.incomeByCategory.singleDays).toLocaleString()} SEK</span>
              </div>
            </div>
          </div>

          {/* Income by Type */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
              <FaChartBar className="mr-2 text-blue-500" />
              Inkomst per typ (Hunddagis)
            </h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center p-3 bg-blue-50 rounded-lg">
                <span className="text-sm font-medium text-gray-700">Heltid</span>
                <span className="text-lg font-semibold text-blue-600">{Math.round(stats.incomeByType.fulltime).toLocaleString()} SEK</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-yellow-50 rounded-lg">
                <span className="text-sm font-medium text-gray-700">Deltid (3 dagar)</span>
                <span className="text-lg font-semibold text-yellow-600">{Math.round(stats.incomeByType.parttime3).toLocaleString()} SEK</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-purple-50 rounded-lg">
                <span className="text-sm font-medium text-gray-700">Deltid (2 dagar)</span>
                <span className="text-lg font-semibold text-purple-600">{Math.round(stats.incomeByType.parttime2).toLocaleString()} SEK</span>
              </div>
              {statisticsFilter.includeSingleDays && (
                <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg border-t-2 border-gray-200 mt-3 pt-3">
                  <span className="text-sm font-medium text-gray-700">Enstaka dagar</span>
                  <span className="text-lg font-semibold text-green-600">{Math.round(stats.incomeByType.singleDay).toLocaleString()} SEK</span>
                </div>
              )}
              {statisticsFilter.includeBoarding && (
                <div className="flex justify-between items-center p-3 bg-orange-50 rounded-lg border-t-2 border-gray-200 mt-3 pt-3">
                  <span className="text-sm font-medium text-gray-700">Hundpensionat</span>
                  <span className="text-lg font-semibold text-orange-600">{Math.round(stats.incomeByType.boarding).toLocaleString()} SEK</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pricing Information */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Prisinformation</h3>
          <div>
            <h4 className="font-semibold text-gray-800 mb-3">Priser</h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>Heltid:</span>
                <span className="font-semibold">{PRICES.fulltime} SEK/månad</span>
              </div>
              <div className="flex justify-between">
                <span>Deltid (3 dagar):</span>
                <span className="font-semibold">{PRICES.parttime3} SEK/månad</span>
              </div>
              <div className="flex justify-between">
                <span>Deltid (2 dagar):</span>
                <span className="font-semibold">{PRICES.parttime2} SEK/månad</span>
              </div>
              <div className="flex justify-between">
                <span>Enstaka dag:</span>
                <span className="font-semibold">{PRICES.singleDay} SEK</span>
              </div>
              <div className="flex justify-between">
                <span>Hundpensionat:</span>
                <span className="font-semibold">{PRICES.boarding} SEK/dygn</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderDogs = () => {
    // Filter dogs based on search and filters
    const filteredDogs = dogs.filter(dog => {
      // Search filter
      if (dogsTabSearch.trim()) {
        const searchLower = dogsTabSearch.toLowerCase();
        const matchesSearch = dog.name.toLowerCase().includes(searchLower) ||
          dog.owner.toLowerCase().includes(searchLower) ||
          (dog.breed && dog.breed.toLowerCase().includes(searchLower)) ||
          (dog.phone && dog.phone.toLowerCase().includes(searchLower));
        if (!matchesSearch) return false;
      }

      // Type filter
      if (dogsTypeFilter !== 'all') {
        if (dog.type !== dogsTypeFilter) {
          return false;
        }
      }

      // Active/Inactive filter
      if (dogsActiveFilter !== 'all') {
        if (dogsActiveFilter === 'active' && !dog.isActive) {
          return false;
        }
        if (dogsActiveFilter === 'inactive' && dog.isActive) {
          return false;
        }
      }

      return true;
    });

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">
            Hundar{dogsStatus === 'ready' && ` (${dogs.length}${filteredDogs.length !== dogs.length ? `, visar ${filteredDogs.length}` : ''})`}
          </h2>
          {(userRole === 'admin' || userRole === 'platschef') && (
            <button
              onClick={() => openDogModal()}
              className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors text-sm sm:text-base w-full sm:w-auto"
            >
              <FaPlus className="mr-2" /> Lägg till hund
            </button>
          )}
        </div>

        {/* Search and Filters */}
        {dogs.length > 0 && (
          <div className="bg-white rounded-lg shadow-md p-3 sm:p-4 space-y-3 sm:space-y-4">
            {/* Search input */}
            <div>
              <input
                type="text"
                placeholder="Sök på namn, ägare, ras eller telefon..."
                value={dogsTabSearch}
                onChange={(e) => setDogsTabSearch(e.target.value)}
                className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm sm:text-base"
              />
            </div>

            {/* Filter controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-3 sm:pt-4 border-t border-gray-200">
              {/* Type Filter */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Typ
                </label>
                <select
                  value={dogsTypeFilter}
                  onChange={(e) => setDogsTypeFilter(e.target.value as 'all' | 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding')}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                >
                  <option value="all">Alla typer</option>
                  <option value="fulltime">Heltid</option>
                  <option value="parttime-3">Deltid 3 dagar</option>
                  <option value="parttime-2">Deltid 2 dagar</option>
                  <option value="singleDay">Enstaka dag</option>
                  <option value="boarding">Hundpensionat</option>
                </select>
              </div>

              {/* Active/Inactive Filter */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Status
                </label>
                <select
                  value={dogsActiveFilter}
                  onChange={(e) => setDogsActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                >
                  <option value="all">Alla</option>
                  <option value="active">Aktiva</option>
                  <option value="inactive">Inaktiva</option>
                </select>
              </div>
            </div>

            {/* Clear filters button */}
            {(dogsTabSearch.trim() || dogsTypeFilter !== 'all' || dogsActiveFilter !== 'all') && (
              <div className="pt-2">
                <button
                  onClick={() => {
                    setDogsTabSearch('');
                    setDogsTypeFilter('all');
                    setDogsActiveFilter('all');
                  }}
                  className="text-sm text-gray-600 hover:text-primary flex items-center gap-1"
                >
                  <FaTimes className="text-xs" /> Rensa alla filter
                </button>
              </div>
            )}
          </div>
        )}

        {dogsStatus === 'loading' ? <p role="status">Läser hundregistret…</p> : dogsStatus === 'error' ? (
          <p role="alert">
            Hundregistret kunde inte läsas.{' '}
            <button type="button" className="underline" onClick={() => setDogsRetry(i => i + 1)}>Försök igen</button>
          </p>
        ) : dogs.length === 0 ? (
          <div className="bg-white rounded-lg shadow-lg p-12 text-center">
            <FaDog className="text-6xl mx-auto mb-4 text-gray-300" />
            <p className="text-gray-500 mb-4">Inga hundar tillagda än</p>
            {(userRole === 'admin' || userRole === 'platschef') && (
              <button
                onClick={() => openDogModal()}
                className="flex items-center bg-primary text-white px-4 py-2 rounded-md hover:bg-primary-dark transition-colors mx-auto"
              >
                <FaPlus className="mr-2" /> Lägg till första hunden
              </button>
            )}
          </div>
        ) : filteredDogs.length === 0 ? (
          <div className="bg-white rounded-lg shadow-lg p-12 text-center">
            <FaDog className="text-6xl mx-auto mb-4 text-gray-300" />
            <p className="text-gray-500 mb-2">Inga hundar matchar sökningen</p>
            <p className="text-sm text-gray-400">Försök med en annan sökterm</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {filteredDogs.map((dog) => (
              <div key={dog.id} className="bg-white rounded-lg shadow-lg p-3 sm:p-4 border-l-4 border-primary">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <div className={`px-3 py-1 rounded-full text-sm font-semibold bg-gray-100 text-gray-800 inline-block`}>
                      {dog.name}
                    </div>
                  </div>
                  {(userRole === 'admin' || userRole === 'platschef') && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => openDogModal(dog)}
                        className="text-gray-600 hover:text-primary"
                      >
                        <FaEdit />
                      </button>
                      <button
                        onClick={() => deleteDog(dog.id)}
                        className="text-gray-600 hover:text-red-600"
                      >
                        <FaTrash />
                      </button>
                    </div>
                  )}
                </div>
                <div className="space-y-1 text-sm">
                  <p><strong>Ras:</strong> {dog.breed || '-'}</p>
                  <p><strong>Ålder:</strong> {dog.age || '-'}</p>
                  <p><strong>Ägare:</strong> {dog.owner}</p>
                  <p><strong>Telefon:</strong> {dog.phone || '-'}</p>
                  {dog.type && (
                    <p><strong>Typ:</strong> {
                      dog.type === 'fulltime' ? 'Heltid' :
                        dog.type === 'parttime-3' ? 'Deltid 3 dagar' :
                          dog.type === 'parttime-2' ? 'Deltid 2 dagar' :
                            dog.type === 'singleDay' ? 'Enstaka dag' :
                              dog.type === 'boarding' ? 'Hundpensionat' :
                                '-'
                    }</p>
                  )}
                  {dog.notes && (
                    <p className="text-gray-600 italic">{dog.notes}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderSettings = () => {
    const currentSettings = boxSettings;

    const handleAddCage = () => {
      saveBoxSettings({
        ...boxSettings,
        cages: [...currentSettings.cages, { name: `Bur ${currentSettings.cages.length + 1}` }],
      });
    };

    const handleAddFreeArea = () => {
      saveBoxSettings({
        ...boxSettings,
        freeAreas: [...currentSettings.freeAreas, { name: `Fri yta ${currentSettings.freeAreas.length + 1}` }],
      });
    };

    const handleRemoveCage = (index: number) => {
      if (confirm('Är du säker på att du vill ta bort denna bur?')) {
        saveBoxSettings({
          ...boxSettings,
          cages: currentSettings.cages.filter((_, i) => i !== index),
        });
      }
    };

    const handleRemoveFreeArea = (index: number) => {
      if (confirm('Är du säker på att du vill ta bort denna fria yta?')) {
        saveBoxSettings({
          ...boxSettings,
          freeAreas: currentSettings.freeAreas.filter((_, i) => i !== index),
        });
      }
    };

    const handleStartEdit = (type: 'cage' | 'free-area', index: number) => {
      const item = type === 'cage' ? currentSettings.cages[index] : currentSettings.freeAreas[index];
      setEditingBoxIndex({ type, index });
      setEditingBoxName(item.name);
    };

    const handleSaveEdit = () => {
      if (!editingBoxIndex || !editingBoxName.trim()) return;

      const newSettings: BoxSettings = {
        ...boxSettings,
        ...(editingBoxIndex.type === 'cage'
          ? { cages: currentSettings.cages.map((cage, i) => i === editingBoxIndex.index ? { name: editingBoxName.trim() } : cage) }
          : { freeAreas: currentSettings.freeAreas.map((area, i) => i === editingBoxIndex.index ? { name: editingBoxName.trim() } : area) }
        ),
      };
      saveBoxSettings(newSettings);
      setEditingBoxIndex(null);
      setEditingBoxName('');
    };

    const handleCancelEdit = () => {
      setEditingBoxIndex(null);
      setEditingBoxName('');
    };

    return (
      <div className="space-y-3 sm:space-y-6">
        {/* Employee Management Section - Only for admin and platschef - MOVED TO TOP */}
        {(userRole === 'admin' || userRole === 'platschef') && (
          <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 mb-4 sm:mb-6">
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Anställda</h2>
              <button
                onClick={() => openEmployeeModal()}
                className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors text-sm sm:text-base w-full sm:w-auto"
              >
                <FaPlus className="mr-2" /> Lägg till anställd
              </button>
            </div>

            {userRole === 'admin' && (
              <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-md">
                <p className="text-sm text-blue-800">
                  <FaInfoCircle className="inline mr-2" />
                  Som admin kan du skapa nya inloggningskonton för anställda genom att ange ett lösenord när du skapar en ny anställd.
                </p>
              </div>
            )}

            {userRole === 'platschef' && (
              <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md">
                <p className="text-sm text-yellow-800">
                  <FaInfoCircle className="inline mr-2" />
                  Som platschef kan du länka till befintliga konton genom att ange e-postadressen. Endast admin kan skapa nya konton.
                </p>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left py-2 px-3 text-sm font-semibold text-gray-700">Namn</th>
                    <th className="text-left py-2 px-3 text-sm font-semibold text-gray-700">E-post</th>
                    <th className="text-left py-2 px-3 text-sm font-semibold text-gray-700">Telefon</th>
                    <th className="text-left py-2 px-3 text-sm font-semibold text-gray-700">Roll</th>
                    <th className="text-left py-2 px-3 text-sm font-semibold text-gray-700">Status</th>
                    <th className="text-right py-2 px-3 text-sm font-semibold text-gray-700">Åtgärder</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <tr key={employee.id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-2 px-3 text-sm">{employee.name}</td>
                      <td className="py-2 px-3 text-sm">{employee.email}</td>
                      <td className="py-2 px-3 text-sm">{employee.phone || '-'}</td>
                      <td className="py-2 px-3 text-sm">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                          employee.role === 'admin' ? 'bg-orange-100 text-orange-800'
                          : employee.role === 'platschef' ? 'bg-purple-100 text-purple-800'
                          : 'bg-green-100 text-green-800'
                        }`}>
                          {employee.role === 'admin' ? 'Admin' : employee.role === 'platschef' ? 'Platschef' : 'Anställd'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-sm">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${employee.is_active
                          ? 'bg-green-100 text-green-800'
                          : 'bg-gray-100 text-gray-800'
                          }`}>
                          {employee.is_active ? 'Aktiv' : 'Inaktiv'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-sm text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => openEmployeeModal(employee)}
                            className="text-blue-600 hover:text-blue-800"
                            title="Redigera"
                          >
                            <FaEdit />
                          </button>
                          <button
                            onClick={() => handleDeleteEmployee(employee.id)}
                            className="text-red-600 hover:text-red-800"
                            title="Ta bort"
                          >
                            <FaTrash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {employees.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-400 text-sm">
                        Inga anställda registrerade
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4 sm:mb-6">Box-inställningar</h2>


          {/* Cages Section */}
          <div className="mb-6 sm:mb-8">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 mb-3 sm:mb-4">
              <h3 className="text-lg sm:text-xl font-semibold text-gray-800">Burar</h3>
              <button
                onClick={handleAddCage}
                className="flex items-center justify-center bg-blue-500 text-white px-3 sm:px-4 py-2 rounded-md hover:bg-blue-600 transition-colors text-sm sm:text-base w-full sm:w-auto"
              >
                <FaPlus className="mr-2" /> Lägg till bur
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {currentSettings.cages.map((cage, index) => (
                <div
                  key={index}
                  className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4 flex items-center justify-between"
                >
                  {editingBoxIndex?.type === 'cage' && editingBoxIndex.index === index ? (
                    <div className="flex-1 flex gap-2">
                      <input
                        type="text"
                        value={editingBoxName}
                        onChange={(e) => setEditingBoxName(e.target.value)}
                        className="flex-1 px-2 py-1 border border-blue-300 rounded-md"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit();
                          if (e.key === 'Escape') handleCancelEdit();
                        }}
                        autoFocus
                      />
                      <button
                        onClick={handleSaveEdit}
                        className="px-2 py-1 bg-green-500 text-white rounded-md hover:bg-green-600 text-sm"
                      >
                        ✓
                      </button>
                      <button
                        onClick={handleCancelEdit}
                        className="px-2 py-1 bg-gray-500 text-white rounded-md hover:bg-gray-600 text-sm"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="text-lg">🏠</span>
                        <span className="font-medium text-gray-800">{cage.name}</span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleStartEdit('cage', index)}
                          className="text-blue-600 hover:text-blue-800"
                          title="Redigera namn"
                        >
                          <FaEdit />
                        </button>
                        <button
                          onClick={() => handleRemoveCage(index)}
                          className="text-red-600 hover:text-red-800"
                          title="Ta bort"
                        >
                          <FaTrash />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {currentSettings.cages.length === 0 && (
                <div className="col-span-full text-center py-8 text-gray-400">
                  Inga burar konfigurerade
                </div>
              )}
            </div>
          </div>

          {/* Free Areas Section */}
          <div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 mb-3 sm:mb-4">
              <h3 className="text-lg sm:text-xl font-semibold text-gray-800">Fria ytor</h3>
              <button
                onClick={handleAddFreeArea}
                className="flex items-center justify-center bg-green-500 text-white px-3 sm:px-4 py-2 rounded-md hover:bg-green-600 transition-colors text-sm sm:text-base w-full sm:w-auto"
              >
                <FaPlus className="mr-2" /> Lägg till fri yta
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {currentSettings.freeAreas.map((area, index) => (
                <div
                  key={index}
                  className="bg-green-50 border-2 border-green-200 rounded-lg p-4 flex items-center justify-between"
                >
                  {editingBoxIndex?.type === 'free-area' && editingBoxIndex.index === index ? (
                    <div className="flex-1 flex gap-2">
                      <input
                        type="text"
                        value={editingBoxName}
                        onChange={(e) => setEditingBoxName(e.target.value)}
                        className="flex-1 px-2 py-1 border border-green-300 rounded-md"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit();
                          if (e.key === 'Escape') handleCancelEdit();
                        }}
                        autoFocus
                      />
                      <button
                        onClick={handleSaveEdit}
                        className="px-2 py-1 bg-green-500 text-white rounded-md hover:bg-green-600 text-sm"
                      >
                        ✓
                      </button>
                      <button
                        onClick={handleCancelEdit}
                        className="px-2 py-1 bg-gray-500 text-white rounded-md hover:bg-gray-600 text-sm"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="text-lg">🏞️</span>
                        <span className="font-medium text-gray-800">{area.name}</span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleStartEdit('free-area', index)}
                          className="text-green-600 hover:text-green-800"
                          title="Redigera namn"
                        >
                          <FaEdit />
                        </button>
                        <button
                          onClick={() => handleRemoveFreeArea(index)}
                          className="text-red-600 hover:text-red-800"
                          title="Ta bort"
                        >
                          <FaTrash />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {currentSettings.freeAreas.length === 0 && (
                <div className="col-span-full text-center py-8 text-gray-400">
                  Inga fria ytor konfigurerade
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p className="text-sm text-yellow-800">
              <strong>Obs:</strong> Ändringar här kommer att påverka nya planeringar. Befintliga planeringar påverkas inte.
            </p>
          </div>
        </div>
      </div>
    );
  };

  // IMPORTANT: All hooks above must be defined before any conditional returns
  // This ensures React hooks are always called in the same order

  // Find matching dogs for an application
  const checkApplicationMatches = async (application: Application) => {
    try {
      const matches = await findMatchingDogs(
        application.owner_phone || '',
        application.dog_name,
        application.owner_email
      );
      setApplicationMatchingDogs(matches);
    } catch (error) {
      console.error('Error finding matching dogs:', error);
      setApplicationMatchingDogs([]);
    }
  };

  // Handle application selection
  const handleSelectApplication = async (application: Application) => {
    setSelectedApplication(application);
    await checkApplicationMatches(application);
  };

  // Add dog directly from application
  const handleAddDogFromApplication = async (application: Application, matchExistingDogId?: string) => {
    console.log('handleAddDogFromApplication called', { application, matchExistingDogId });
    try {
      if (!application) {
        console.error('No application provided');
        alert('Ingen ansökan vald');
        return;
      }
      let newDog: Dog;

      if (matchExistingDogId) {
        // Update existing dog with application data
        const existingDog = dogs.find(d => d.id === matchExistingDogId);
        if (!existingDog) {
          alert('Hund hittades inte');
          return;
        }

        // Update dog with application info (but keep existing data as priority)
        newDog = {
          ...existingDog,
          // Only update fields that are missing in existing dog
          email: existingDog.email || application.owner_email || undefined,
          notes: existingDog.notes || `${existingDog.notes ? existingDog.notes + '\n\n' : ''}Från ansökan: ${application.dog_socialization || ''}`.trim() || undefined,
        };

        await saveDogToDb(newDog);
        const updatedDogs = dogs.map(d => d.id === matchExistingDogId ? newDog : d);
        setDogs(updatedDogs);

        // Update application status to matched
        await updateApplication(application.id, {
          status: 'matched',
          matched_dog_id: matchExistingDogId,
          matched_by: currentUser?.id,
          matched_at: new Date().toISOString(),
        });
      } else {
        // Create new dog from application

        // Determine dog type from service_type
        let dogType: 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding' | undefined = undefined;
        if (application.service_type === 'daycare') {
          dogType = 'fulltime';
        } else if (application.service_type === 'parttime') {
          if (application.days_per_week === '2') {
            dogType = 'parttime-2';
          } else if (application.days_per_week === '3') {
            dogType = 'parttime-3';
          }
        } else if (application.service_type === 'singleDay' || application.service_type === 'singleDay') {
          dogType = 'singleDay';
        } else if (application.service_type === 'boarding') {
          dogType = 'boarding';
        }

        newDog = {
          id: '',
          name: application.dog_name,
          breed: application.dog_breed || '',
          age: application.dog_age || '',
          owner: application.owner_name,
          phone: application.owner_phone || '',
          email: application.owner_email || undefined,
          notes: `${application.dog_socialization ? `Socialisering: ${application.dog_socialization}\n` : ''}${application.problem_behaviors ? `Problembeteenden: ${application.problem_behaviors}\n` : ''}${application.allergies ? `Allergier: ${application.allergies}\n` : ''}${application.message ? `Meddelande: ${application.message}` : ''}`.trim() || undefined,
          type: dogType,
          isActive: true,
          // Contract fields from application
          ownerAddress: application.owner_address || undefined,
          ownerCity: application.owner_city || undefined,
          ownerPersonalNumber: application.owner_personnummer || undefined,
          chipNumber: application.dog_chip_number || undefined
        };

        console.log('Creating new dog from application:', newDog);
        const savedDog = await saveDogToDb(newDog);
        console.log('Dog saved successfully:', savedDog);
        setDogs([...dogs, savedDog]);

        // Update application status to added
        console.log('Updating application status');
        await updateApplication(application.id, {
          status: 'added',
          matched_dog_id: savedDog.id,
          matched_by: currentUser?.id,
          matched_at: new Date().toISOString(),
        });
        console.log('Application updated successfully');
      }

      // Reload applications to reflect status change
      const filters: { status?: string } = {};
      if (applicationsFilter !== 'all') {
        filters.status = applicationsFilter;
      }
      const updatedApplications = await getApplications(filters);
      setApplications(updatedApplications);
      setBadgeRefresh(n => n + 1);

      // Close selected application
      setSelectedApplication(null);
      setApplicationMatchingDogs([]);

      alert('Hund tillagd!');
    } catch (error) {
      console.error('Error adding dog from application:', error);
      console.error('Error details:', {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      alert(`Fel uppstod vid tillägg av hund: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  // Update application status
  const refreshApplications = async () => {
    const filters: { status?: string } = {};
    if (applicationsFilter !== 'all') filters.status = applicationsFilter;
    setApplications(await getApplications(filters));
    setApplicationsLoadError(false);
    setBadgeRefresh(n => n + 1);
  };

  const handleUpdateApplicationStatus = async (application: Application, newStatus: Application['status']) => {
    if (newStatus === 'rejected') {
      setRejectionDraft(application.rejection_reason ?? '');
      setRejectModalApp(application);
      return;
    }
    try {
      const wasNotApproved = application.status !== 'approved' && application.status !== 'matched' && application.status !== 'added';
      const movingToApproved = newStatus === 'approved' || newStatus === 'matched' || newStatus === 'added';
      await updateApplication(application.id, { status: newStatus });
      await refreshApplications();
      if (selectedApplication?.id === application.id) {
        setSelectedApplication({ ...application, status: newStatus });
      }
      if (wasNotApproved && movingToApproved) {
        sendNotification({ kind: 'application_decision', application_id: application.id });
      }
    } catch (error) {
      console.error('Error updating application status:', error);
      alert('Fel uppstod vid uppdatering av ansökan');
    }
  };

  const openConvertModal = (app: Application) => {
    if (conversionInFlight.current || app.status === 'added' || convertedInThisSession.current.has(app.id)) return;
    setConversionFeedback(null);
    setConvertingApp(app);
    setConvertForm({
      customer_name: app.owner_name || '',
      customer_email: app.owner_email || '',
      customer_phone: app.owner_phone || '',
      customer_address: app.owner_address || '',
      customer_city: app.owner_city || '',
      customer_personal_number: app.owner_personnummer || '',
      dog_name: app.dog_name || '',
      dog_breed: app.dog_breed || '',
      dog_age: app.dog_age || '',
      dog_gender: app.dog_gender || '',
      dog_height: app.dog_height || '',
      dog_chip_number: app.dog_chip_number || '',
      is_neutered: app.is_neutered || '',
      dog_socialization: app.dog_socialization || '',
      problem_behaviors: app.problem_behaviors || '',
      allergies: app.allergies || '',
    });
    setSendInvite(false);
  };

  const handleConvertApplication = async () => {
    if (!convertingApp || !currentUser || !supabase || conversionInFlight.current ||
      convertingApp.status === 'added' || convertedInThisSession.current.has(convertingApp.id)) return;
    if (!convertForm.customer_name.trim() || !convertForm.customer_email.trim() || !convertForm.dog_name.trim()) {
      alert('Namn, e-post och hundens namn krävs.');
      return;
    }
    conversionInFlight.current = true;
    setConverting(true);
    const applicationId = convertingApp.id;
    const shouldInvite = sendInvite;
    let customerId: string | null = null;
    try {
      const customer = await saveCustomer({
        email: convertForm.customer_email.trim().toLowerCase(),
        name: convertForm.customer_name.trim(),
        phone: convertForm.customer_phone.trim() || null,
        address: convertForm.customer_address.trim() || null,
        city: convertForm.customer_city.trim() || null,
        personal_number: convertForm.customer_personal_number.trim() || null,
        invite_status: 'not_invited',
      });
      customerId = customer.id;

      const newDog: Dog = {
        id: crypto.randomUUID(),
        name: convertForm.dog_name.trim(),
        breed: convertForm.dog_breed.trim(),
        age: convertForm.dog_age.trim(),
        owner: convertForm.customer_name.trim(),
        phone: convertForm.customer_phone.trim(),
        email: convertForm.customer_email.trim() || undefined,
        notes: [
          convertForm.dog_socialization && `Socialisering: ${convertForm.dog_socialization}`,
          convertForm.problem_behaviors && `Problembeteenden: ${convertForm.problem_behaviors}`,
          convertForm.allergies && `Allergier: ${convertForm.allergies}`,
          convertForm.is_neutered && `Kastrerad/steriliserad: ${convertForm.is_neutered}`,
          convertForm.dog_height && `Höjd: ${convertForm.dog_height}`,
        ].filter(Boolean).join('\n') || undefined,
        isActive: true,
        ownerAddress: convertForm.customer_address.trim() || undefined,
        ownerCity: convertForm.customer_city.trim() || undefined,
        ownerPersonalNumber: convertForm.customer_personal_number.trim() || undefined,
        chipNumber: convertForm.dog_chip_number.trim() || undefined,
        gender: convertForm.dog_gender.trim() || undefined,
      };
      const savedDog = await saveDogToDb(newDog);
      await setCustomerDogs(customerId, [savedDog.id]);
      const updated = await updateApplication(applicationId, { status: 'added', matched_dog_id: savedDog.id });
      if (updated.id !== applicationId || updated.status !== 'added') throw new Error('Conversion not acknowledged');
      convertedInThisSession.current.add(applicationId);
      setApplications(rows => rows.map(row => row.id === applicationId ? updated : row));
      setDogs(rows => [...rows.filter(dog => dog.id !== savedDog.id), savedDog]);
    } catch {
      if (customerId) convertedInThisSession.current.add(applicationId);
      setConvertingApp(null);
      setSelectedApplication(null);
      setConversionFeedback({ error: true, text: customerId
        ? 'Kontot finns men ansökan kunde inte bekräftas som tillagd. Ingen inbjudan skickades. Kontrollera samma konto under Kunder.'
        : 'Kundkontot kunde inte bekräftas. Ingen inbjudan skickades. Kontrollera Kunder innan du försöker igen.' });
      conversionInFlight.current = false;
      setConverting(false);
      return;
    }

    let invitationConfirmed = false;
    let invitationError = '';
    if (shouldInvite) {
      try {
        const result = await inviteCustomer(customerId);
        invitationConfirmed = result.ok;
        invitationError = result.error ?? '';
      } catch { /* an unconfirmed response is not a successful invite */ }
    }
    setConvertingApp(null);
    setSelectedApplication(null);
    setConversionFeedback(shouldInvite
      ? invitationConfirmed
        ? { error: false, text: 'Kundkontot är sparat och mejltjänsten tog emot utskicket.' }
        : { error: true, text: `Kundkontot är sparat, men utskicket kunde inte bekräftas. ${invitationError} Kontrollera samma konto under Kunder innan du försöker igen.` }
      : { error: false, text: 'Kundkontot är sparat. Ingen inbjudan skickades.' });
    conversionInFlight.current = false;
    setConverting(false);
    void refreshApplications().catch(() => setApplicationsLoadError(true));
  };

  const handleConfirmRejection = async () => {
    if (!rejectModalApp) return;
    const reason = rejectionDraft.trim();
    if (!reason) {
      alert('Du måste ange en anledning.');
      return;
    }
    setRejectingNow(true);
    try {
      await updateApplication(rejectModalApp.id, {
        status: 'rejected',
        rejection_reason: reason,
        rejected_by: currentUser?.id,
        rejected_at: new Date().toISOString(),
      });
      sendNotification({ kind: 'application_decision', application_id: rejectModalApp.id });
      await refreshApplications();
      if (selectedApplication?.id === rejectModalApp.id) {
        setSelectedApplication({
          ...rejectModalApp,
          status: 'rejected',
          rejection_reason: reason,
          rejected_by: currentUser?.id,
          rejected_at: new Date().toISOString(),
        });
      }
      setRejectModalApp(null);
      setRejectionDraft('');
    } catch (error) {
      console.error('Error rejecting application:', error);
      alert('Fel uppstod vid avslag av ansökan');
    } finally {
      setRejectingNow(false);
    }
  };

  const handleDeleteApplication = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm('Är du säker på att du vill ta bort denna ansökan? Detta går inte att ångra.')) {
      try {
        await deleteApplication(id);
        await refreshApplications();
      } catch (error) {
        console.error('Error deleting application:', error);
        alert('Ett fel uppstod när ansökan skulle tas bort.');
      }
    }
  };

  const renderApplications = (section: RequestSection) => {
    if (userRole !== 'admin' && userRole !== 'platschef') {
      return renderDashboard();
    }

    const filteredApplications = applications.filter(application => webRequestSection(application.service_type) === section);
    const title = section === 'daycare' ? 'Dagisansökningar' : section === 'boarding' ? 'Pensionat och enstaka dagar från webben' : 'Övriga webbärenden';

    const getStatusBadge = (status: Application['status']) => {
      const badges: Record<Application['status'], { text: string; color: string }> = {
        'new': { text: 'Ny', color: 'bg-blue-100 text-blue-800' },
        'reviewed': { text: 'Granskad', color: 'bg-yellow-100 text-yellow-800' },
        'approved': { text: 'Godkänd', color: 'bg-green-100 text-green-800' },
        'rejected': { text: 'Avslagen', color: 'bg-red-100 text-red-800' },
        'matched': { text: 'Matchad', color: 'bg-purple-100 text-purple-800' },
        'added': { text: 'Tillagd', color: 'bg-green-200 text-green-900' },
      };
      const badge = badges[status] || badges['new'];
      return (
        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${badge.color}`}>
          {badge.text}
        </span>
      );
    };

    const HISTORY_STATUSES: Application['status'][] = ['approved', 'rejected', 'matched', 'added'];
    const activeApps = filteredApplications.filter(a => !HISTORY_STATUSES.includes(a.status));
    const historyApps = filteredApplications.filter(a => HISTORY_STATUSES.includes(a.status));
    const showSplit = applicationsFilter === 'all';

    const renderRow = (application: Application) => (
      <div
        key={application.id}
        className={`p-3 sm:p-4 hover:bg-gray-50 cursor-pointer transition-colors ${selectedApplication?.id === application.id ? 'bg-blue-50 border-l-4 border-blue-500' : ''}`}
        onClick={() => handleSelectApplication(application)}
      >
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-start gap-2 sm:gap-0">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-2">
              <h3 className="text-base sm:text-lg font-semibold text-gray-900 truncate">
                {application.dog_name}
              </h3>
              {getStatusBadge(application.status)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs sm:text-sm text-gray-600">
              <div><span className="font-medium">Ägare:</span> {application.owner_name}</div>
              <div><span className="font-medium">Telefon:</span> {application.owner_phone || 'Saknas'}</div>
              <div><span className="font-medium">E-post:</span> <span className="truncate block">{application.owner_email}</span></div>
              <div><span className="font-medium">Tjänst:</span> {application.service_type}</div>
            </div>
            <div className="mt-2 text-xs text-gray-500">
              {new Date(application.created_at).toLocaleDateString('sv-SE')} {new Date(application.created_at).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}
            </div>
            {application.status === 'rejected' && application.rejection_reason && (
              <div className="mt-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 inline-block max-w-full">
                <span className="font-semibold">Avslag-anledning:</span> {application.rejection_reason}
              </div>
            )}
          </div>

          <button
            onClick={(e) => handleDeleteApplication(e, application.id)}
            className="text-gray-400 hover:text-red-500 p-2 rounded-full hover:bg-red-50 transition-colors ml-2"
            title="Ta bort ansökan"
          >
            <FaTrash />
          </button>
        </div>
      </div>
    );

    if (applicationsLoading) return <p role="status" className="text-sm text-slate-600">Läser webbärenden…</p>;

    if (applicationsLoadError) {
      return (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-4">
          <p>Ansökningarna kunde inte hämtas. Det betyder inte att listan är tom.</p>
          <button type="button" className="mt-2 underline"
            onClick={() => void refreshApplications().catch(() => setApplicationsLoadError(true))}>
            Försök igen
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">{title} ({filteredApplications.length})</h2>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-4 w-full sm:w-auto">
            <select
              value={applicationsFilter}
              onChange={(e) => setApplicationsFilter(e.target.value as typeof applicationsFilter)}
              className="flex-1 sm:flex-none px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
            >
              <option value="all">Alla statusar</option>
              <option value="new">Nya</option>
              <option value="reviewed">Granskade</option>
              <option value="approved">Godkända</option>
              <option value="rejected">Avslagna</option>
              <option value="matched">Matchade</option>
              <option value="added">Tillagda</option>
            </select>

          </div>
        </div>

        {showSplit ? (
          <>
            <div>
              <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-2">
                Aktiva ({activeApps.length})
              </h3>
              <div className="bg-white rounded-lg shadow-md overflow-hidden">
                {activeApps.length === 0 ? (
                  <div className="p-6 text-center text-gray-500 text-sm">Inga aktiva ansökningar.</div>
                ) : (
                  <div className="divide-y divide-gray-200">{activeApps.map(renderRow)}</div>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-2">
                Historik ({historyApps.length})
              </h3>
              <div className="bg-white rounded-lg shadow-md overflow-hidden">
                {historyApps.length === 0 ? (
                  <div className="p-6 text-center text-gray-500 text-sm">Ingen historik ännu.</div>
                ) : (
                  <>
                    <div className="divide-y divide-gray-200">
                      {historyApps.slice(0, historyVisible).map(renderRow)}
                    </div>
                    {historyVisible < historyApps.length && (
                      <button
                        onClick={() => setHistoryVisible(v => v + 10)}
                        className="w-full py-3 text-sm text-gray-600 hover:text-gray-900 border-t border-gray-200"
                      >
                        Visa fler ({historyApps.length - historyVisible} kvar)
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="bg-white rounded-lg shadow-md overflow-hidden">
            {filteredApplications.length === 0 ? (
              <div className="p-6 sm:p-8 text-center text-gray-500 text-sm sm:text-base">
                Inga ansökningar hittades
              </div>
            ) : (
              <div className="divide-y divide-gray-200">{filteredApplications.map(renderRow)}</div>
            )}
          </div>
        )}

        {/* Application Detail Modal */}
        {selectedApplication && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h3 className="text-2xl font-bold text-gray-900">
                  Ansökan: {selectedApplication.dog_name}
                </h3>
                <button
                  onClick={() => {
                    setSelectedApplication(null);
                    setApplicationMatchingDogs([]);
                  }}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <FaTimes className="text-gray-500" />
                </button>
              </div>

              <div className="p-6 space-y-6">
                {/* Status and Actions */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {getStatusBadge(selectedApplication.status)}
                  <div className="flex gap-2 flex-wrap">
                    {selectedApplication.status !== 'added' && !convertedInThisSession.current.has(selectedApplication.id) && (
                      <button
                        onClick={() => openConvertModal(selectedApplication)}
                        className="px-3 py-2 bg-primary text-white rounded-md text-sm font-semibold hover:bg-primary/90"
                      >
                        Skapa kundkonto
                      </button>
                    )}
                    <select
                      value={selectedApplication.status}
                      onChange={(e) => handleUpdateApplicationStatus(selectedApplication, e.target.value as Application['status'])}
                      className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary"
                    >
                      <option value="new">Ny</option>
                      <option value="reviewed">Granskad</option>
                      <option value="approved">Godkänd</option>
                      <option value="rejected">Avslagen</option>
                      <option value="matched">Matchad</option>
                      <option value="added">Tillagd</option>
                    </select>
                  </div>
                </div>

                {selectedApplication.status === 'rejected' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                    <h4 className="font-semibold text-red-900 mb-2">Avslag</h4>
                    {selectedApplication.rejection_reason ? (
                      <p className="text-sm text-red-900 whitespace-pre-wrap mb-2">{selectedApplication.rejection_reason}</p>
                    ) : (
                      <p className="text-sm text-red-700 italic mb-2">Ingen anledning angiven.</p>
                    )}
                    {selectedApplication.rejected_at && (
                      <p className="text-xs text-red-700">
                        {new Date(selectedApplication.rejected_at).toLocaleString('sv-SE')}
                      </p>
                    )}
                    <button
                      onClick={() => {
                        setRejectionDraft(selectedApplication.rejection_reason ?? '');
                        setRejectModalApp(selectedApplication);
                      }}
                      className="mt-2 text-xs text-red-800 hover:text-red-900 underline"
                    >
                      Redigera anledning
                    </button>
                  </div>
                )}

                {/* Owner Information */}
                <div className="bg-gray-50 rounded-lg p-4">
                  <h4 className="font-semibold text-gray-900 mb-3">Ägareinformation</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="font-medium">Namn:</span> {selectedApplication.owner_name}
                    </div>
                    <div>
                      <span className="font-medium">E-post:</span> {selectedApplication.owner_email}
                    </div>
                    <div>
                      <span className="font-medium">Telefon:</span> {selectedApplication.owner_phone || 'Saknas'}
                    </div>
                    <div>
                      <span className="font-medium">Adress:</span> {selectedApplication.owner_address || 'Saknas'}
                    </div>
                    {selectedApplication.owner_city && (
                      <div>
                        <span className="font-medium">Ort:</span> {selectedApplication.owner_city}
                      </div>
                    )}
                    {selectedApplication.owner_postal_code && (
                      <div>
                        <span className="font-medium">Postnummer:</span> {selectedApplication.owner_postal_code}
                      </div>
                    )}
                    <div>
                      <span className="font-medium">Personnummer:</span> {selectedApplication.owner_personnummer || 'Saknas'}
                    </div>
                  </div>
                </div>

                {/* Dog Information */}
                <div className="bg-gray-50 rounded-lg p-4">
                  <h4 className="font-semibold text-gray-900 mb-3">Hundinformation</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="font-medium">Namn:</span> {selectedApplication.dog_name}
                    </div>
                    <div>
                      <span className="font-medium">Ras:</span> {selectedApplication.dog_breed || 'Saknas'}
                    </div>
                    <div>
                      <span className="font-medium">Ålder:</span> {selectedApplication.dog_age || 'Saknas'}
                    </div>
                    <div>
                      <span className="font-medium">Kön:</span> {selectedApplication.dog_gender || 'Saknas'}
                    </div>
                    <div>
                      <span className="font-medium">Höjd:</span> {selectedApplication.dog_height || 'Saknas'}
                    </div>
                    <div>
                      <span className="font-medium">Kastrerad:</span> {selectedApplication.is_neutered || 'Saknas'}
                    </div>
                    <div>
                      <span className="font-medium">Chipnummer:</span> {selectedApplication.dog_chip_number || 'Saknas'}
                    </div>
                  </div>
                </div>

                {/* Service Information */}
                <div className="bg-gray-50 rounded-lg p-4">
                  <h4 className="font-semibold text-gray-900 mb-3">Tjänstinformation</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="font-medium">Tjänsttyp:</span> {selectedApplication.service_type}
                    </div>
                    {selectedApplication.days_per_week && (
                      <div>
                        <span className="font-medium">Dagar per vecka:</span> {selectedApplication.days_per_week}
                      </div>
                    )}
                    {selectedApplication.start_date && (
                      <div>
                        <span className="font-medium">Startdatum:</span> {new Date(selectedApplication.start_date).toLocaleDateString('sv-SE')}
                      </div>
                    )}
                    {selectedApplication.end_date && (
                      <div>
                        <span className="font-medium">Slutdatum:</span> {new Date(selectedApplication.end_date).toLocaleDateString('sv-SE')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Additional Information */}
                {(selectedApplication.dog_socialization || selectedApplication.problem_behaviors || selectedApplication.allergies || selectedApplication.message || selectedApplication.additional_info) && (
                  <div className="bg-gray-50 rounded-lg p-4">
                    <h4 className="font-semibold text-gray-900 mb-3">Ytterligare information</h4>
                    <div className="space-y-2 text-sm">
                      {selectedApplication.dog_socialization && (
                        <div>
                          <span className="font-medium">Socialisering:</span>
                          <p className="text-gray-700 mt-1">{selectedApplication.dog_socialization}</p>
                        </div>
                      )}
                      {selectedApplication.problem_behaviors && (
                        <div>
                          <span className="font-medium">Problembeteenden:</span>
                          <p className="text-gray-700 mt-1">{selectedApplication.problem_behaviors}</p>
                        </div>
                      )}
                      {selectedApplication.allergies && (
                        <div>
                          <span className="font-medium">Allergier:</span>
                          <p className="text-gray-700 mt-1">{selectedApplication.allergies}</p>
                        </div>
                      )}
                      {selectedApplication.message && (
                        <div>
                          <span className="font-medium">Meddelande:</span>
                          <p className="text-gray-700 mt-1">{selectedApplication.message}</p>
                        </div>
                      )}
                      {selectedApplication.additional_info && (
                        <div>
                          <span className="font-medium">Övrig information:</span>
                          <p className="text-gray-700 mt-1">{selectedApplication.additional_info}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Matching Dogs */}
                <div className="bg-blue-50 rounded-lg p-4 border border-blue-200">
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="font-semibold text-gray-900">
                      Matchade hundar ({applicationMatchingDogs.length})
                    </h4>
                    <button
                      onClick={() => checkApplicationMatches(selectedApplication)}
                      className="px-3 py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-sm"
                    >
                      Sök igen
                    </button>
                  </div>
                  {applicationMatchingDogs.length === 0 ? (
                    <p className="text-sm text-gray-600">
                      Ingen matchande hund hittades baserat på telefonnummer/email + hundens namn
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {applicationMatchingDogs.map((dog) => (
                        <div
                          key={dog.id}
                          className="bg-white rounded-lg p-3 border border-blue-200"
                        >
                          <div className="flex justify-between items-center">
                            <div>
                              <div className="font-medium">{dog.name}</div>
                              <div className="text-sm text-gray-600">
                                Ägare: {dog.owner} | Telefon: {dog.phone}
                                {dog.email && ` | E-post: ${dog.email}`}
                              </div>
                            </div>
                            <button
                              onClick={() => handleAddDogFromApplication(selectedApplication, dog.id)}
                              className="px-3 py-1 bg-green-500 text-white rounded-md hover:bg-green-600 text-sm"
                            >
                              Matcha med denna hund
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Add New Dog Button */}
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => {
                      console.log('Button clicked, selectedApplication:', selectedApplication);
                      if (!selectedApplication) {
                        alert('Ingen ansökan vald');
                        return;
                      }
                      handleAddDogFromApplication(selectedApplication);
                    }}
                    disabled={!selectedApplication}
                    className={`px-6 py-2 bg-primary text-white rounded-md hover:bg-primary-dark font-medium ${!selectedApplication ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    Lägg till som ny hund
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {rejectModalApp && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-2">
                Avslå ansökan: {rejectModalApp.dog_name}
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                Anledningen skickas till kunden via mejl och syns i historiken.
              </p>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Anledning <span className="text-red-500">*</span>
              </label>
              <textarea
                value={rejectionDraft}
                onChange={(e) => setRejectionDraft(e.target.value)}
                rows={5}
                autoFocus
                placeholder="T.ex. Vi har tyvärr inga lediga platser i den valda gruppen just nu."
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm"
              />
              <div className="mt-4 flex justify-end gap-2">
                <button
                  onClick={() => { setRejectModalApp(null); setRejectionDraft(''); }}
                  disabled={rejectingNow}
                  className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-md disabled:opacity-50"
                >
                  Avbryt
                </button>
                <button
                  onClick={handleConfirmRejection}
                  disabled={rejectingNow || !rejectionDraft.trim()}
                  className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50"
                >
                  {rejectingNow ? 'Sparar…' : 'Avslå & skicka mejl'}
                </button>
              </div>
            </div>
          </div>
        )}

        {convertingApp && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h3 className="text-xl font-bold text-gray-900">
                  Skapa kundkonto från ansökan
                </h3>
                <button
                  onClick={() => setConvertingApp(null)}
                  disabled={converting}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors disabled:opacity-50"
                >
                  <FaTimes className="text-gray-500" />
                </button>
              </div>

              <fieldset disabled={converting} className="p-6 space-y-6">
                <p className="text-sm text-gray-600">
                  Justera fälten innan du skapar kontot. Hundens ägaruppgifter
                  kopplas automatiskt till kunden.
                </p>

                {/* Owner */}
                <div>
                  <h4 className="font-semibold text-gray-900 mb-3">Ägare (kund)</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Namn *</span>
                      <input type="text" value={convertForm.customer_name}
                        onChange={e => setConvertForm({...convertForm, customer_name: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">E-post *</span>
                      <input type="email" value={convertForm.customer_email}
                        onChange={e => setConvertForm({...convertForm, customer_email: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Telefon</span>
                      <input type="tel" value={convertForm.customer_phone}
                        onChange={e => setConvertForm({...convertForm, customer_phone: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Personnummer</span>
                      <input type="text" value={convertForm.customer_personal_number}
                        onChange={e => setConvertForm({...convertForm, customer_personal_number: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm md:col-span-2">
                      <span className="block text-gray-700 mb-1">Adress</span>
                      <input type="text" value={convertForm.customer_address}
                        onChange={e => setConvertForm({...convertForm, customer_address: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Stad</span>
                      <input type="text" value={convertForm.customer_city}
                        onChange={e => setConvertForm({...convertForm, customer_city: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                  </div>
                </div>

                {/* Dog */}
                <div>
                  <h4 className="font-semibold text-gray-900 mb-3">Hund</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Namn *</span>
                      <input type="text" value={convertForm.dog_name}
                        onChange={e => setConvertForm({...convertForm, dog_name: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Ras</span>
                      <input type="text" value={convertForm.dog_breed}
                        onChange={e => setConvertForm({...convertForm, dog_breed: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Ålder</span>
                      <input type="text" value={convertForm.dog_age}
                        onChange={e => setConvertForm({...convertForm, dog_age: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Kön</span>
                      <input type="text" value={convertForm.dog_gender}
                        onChange={e => setConvertForm({...convertForm, dog_gender: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Höjd</span>
                      <input type="text" value={convertForm.dog_height}
                        onChange={e => setConvertForm({...convertForm, dog_height: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm">
                      <span className="block text-gray-700 mb-1">Chip-nummer</span>
                      <input type="text" value={convertForm.dog_chip_number}
                        onChange={e => setConvertForm({...convertForm, dog_chip_number: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm md:col-span-2">
                      <span className="block text-gray-700 mb-1">Kastrerad/steriliserad</span>
                      <input type="text" value={convertForm.is_neutered}
                        onChange={e => setConvertForm({...convertForm, is_neutered: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm md:col-span-2">
                      <span className="block text-gray-700 mb-1">Socialisering</span>
                      <textarea value={convertForm.dog_socialization} rows={2}
                        onChange={e => setConvertForm({...convertForm, dog_socialization: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm md:col-span-2">
                      <span className="block text-gray-700 mb-1">Problembeteenden</span>
                      <textarea value={convertForm.problem_behaviors} rows={2}
                        onChange={e => setConvertForm({...convertForm, problem_behaviors: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                    <label className="text-sm md:col-span-2">
                      <span className="block text-gray-700 mb-1">Allergier</span>
                      <textarea value={convertForm.allergies} rows={2}
                        onChange={e => setConvertForm({...convertForm, allergies: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md" />
                    </label>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={sendInvite}
                    onChange={e => setSendInvite(e.target.checked)} />
                  Skicka en inbjudan efter att kundkontot skapats
                </label>
              </fieldset>

              <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4 flex justify-end gap-2">
                <button
                  onClick={() => setConvertingApp(null)}
                  disabled={converting}
                  className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-md disabled:opacity-50"
                >
                  Avbryt
                </button>
                <button
                  onClick={handleConvertApplication}
                  disabled={converting}
                  className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary/90 disabled:opacity-50 font-semibold"
                >
                  {converting ? 'Skapar…' : (sendInvite ? 'Skapa & bjud in' : 'Skapa kundkonto')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderAbsenceFeedback = () => (
    <div className="space-y-2 pb-2">
      {absenceRead === 'loading' && <p role="status" className="text-sm text-slate-600">Läser frånvaroanmälningar…</p>}
      {absenceRead === 'error' && <p role="alert" className="text-sm text-red-800">Frånvaroanmälningarna kunde inte hämtas. Det betyder inte att listan är tom.</p>}
      {absenceDecisionError && <p role="alert" className="text-sm text-red-800">{absenceDecisionError}</p>}
      <button type="button" disabled={absenceRead === 'loading'} className="text-sm underline disabled:opacity-50" onClick={() => {
        setAbsenceDecisionError('');
        setAbsenceReload(value => value + 1);
      }}>Hämta senaste frånvaro</button>
    </div>
  );

  // Render staff schedules view (for admin/platschef) — week grid + bulk creation.
  const renderStaffSchedules = () => (
    <>
    {renderAbsenceFeedback()}
    <StaffSchedulingTab
      employees={employees}
      schedules={staffSchedules}
      absences={staffAbsences}
      onSaveSchedule={handleSaveSchedule}
      onDeleteSchedule={handleDeleteSchedule}
      onBulkSaveSchedules={handleBulkSaveSchedules}
      onApproveAbsence={handleApproveAbsence}
      onRejectAbsence={handleRejectAbsence}
    />
    </>
  );

  // Calculate hours worked for an employee in a given month
  const calculateHoursForMonth = (employeeId: string, yearMonth: string): number => {
    const [year, month] = yearMonth.split('-').map(Number);
    const startDate = `${yearMonth}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${yearMonth}-${lastDay.toString().padStart(2, '0')}`;

    const monthSchedules = staffSchedules.filter(s =>
      s.employee_id === employeeId &&
      s.date >= startDate &&
      s.date <= endDate &&
      s.start_time &&
      s.end_time
    );

    let totalHours = 0;
    monthSchedules.forEach(schedule => {
      const start = new Date(`2000-01-01T${schedule.start_time}`);
      const end = new Date(`2000-01-01T${schedule.end_time}`);
      // Handle overnight shifts (end time < start time)
      if (end < start) {
        end.setDate(end.getDate() + 1);
      }
      const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
      totalHours += hours;
    });

    return Math.round(totalHours * 100) / 100; // Round to 2 decimals
  };

  // Render staff hours view (for admin/platschef)
  const renderStaffHours = () => {
    const [year, month] = hoursViewMonth.split('-').map(Number);
    const monthName = new Date(year, month - 1, 1).toLocaleDateString('sv-SE', { month: 'long', year: 'numeric' });

    // Calculate hours for each employee
    const employeeHours = employees
      .filter(e => e.is_active)
      .map(employee => ({
        employee,
        hours: calculateHoursForMonth(employee.id, hoursViewMonth),
      }))
      .sort((a, b) => b.hours - a.hours); // Sort by hours descending

    const totalHours = employeeHours.reduce((sum, eh) => sum + eh.hours, 0);

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 mb-4 sm:mb-6">
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Schemalagda timmar</h2>
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-gray-700">Månad:</label>
              <input
                type="month"
                value={hoursViewMonth}
                onChange={(e) => setHoursViewMonth(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-md text-sm"
              />
            </div>
          </div>

          <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
            <div className="text-lg font-semibold text-blue-900">
              Totalt schemalagda timmar för {monthName}: <span className="text-2xl">{totalHours.toFixed(2)}</span> timmar
            </div>
          </div>

          <p className="mb-4 text-sm text-slate-600">Visar schemalagda pass för aktiv personal. Raster och frånvaro dras inte av. Siffran är inte faktiskt arbetad tid.</p>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Anställd
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Timmar ({monthName})
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {employeeHours.map(({ employee, hours }) => (
                  <tr key={employee.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">{employee.name}</div>
                      {employee.email && (
                        <div className="text-sm text-gray-500">{employee.email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="text-sm font-semibold text-gray-900">
                        {hours.toFixed(2)} timmar
                      </div>
                    </td>
                  </tr>
                ))}
                {employeeHours.length === 0 && (
                  <tr>
                    <td colSpan={2} className="px-4 py-8 text-center text-gray-400">
                      Inga scheman registrerade för denna månad
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Render staff absences view (for admin/platschef)
  const renderStaffAbsences = () => {
    const pendingAbsences = staffAbsences.filter(a => a.status === 'pending');
    const approvedAbsences = staffAbsences.filter(a => a.status === 'approved');
    const rejectedAbsences = staffAbsences.filter(a => a.status === 'rejected');

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4 sm:mb-6">Frånvaroanmälningar</h2>

          {renderAbsenceFeedback()}
          {absenceRead === 'ready' && <>
          {/* Pending absences */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold text-gray-800 mb-3">
              Väntar på godkännande ({pendingAbsences.length})
            </h3>
            {pendingAbsences.length === 0 ? (
              <p className="text-gray-400 text-sm">Inga väntande anmälningar</p>
            ) : (
              <div className="space-y-2">
                {pendingAbsences.map(absence => {
                  const employee = employees.find(e => e.id === absence.employee_id);
                  return (
                    <div key={absence.id} className="border border-yellow-200 bg-yellow-50 rounded-lg p-4">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div className="flex-1">
                          <div className="font-medium">{employee?.name || 'Okänd anställd'}</div>
                          <div className="text-sm text-gray-600">
                            {new Date(absence.start_date).toLocaleDateString('sv-SE')} - {new Date(absence.end_date).toLocaleDateString('sv-SE')}
                          </div>
                          <div className="text-sm text-gray-600">
                            Typ: {absence.type === 'sick' ? 'Sjuk' : absence.type === 'vacation' ? 'Semester' : absence.type === 'personal' ? 'Personligt' : 'Annat'}
                            {absence.reason && ` | ${absence.reason}`}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleApproveAbsence(absence.id)}
                            disabled={busyAbsenceRows.includes(absence.id)}
                            className="px-3 py-1 bg-green-500 text-white rounded-md hover:bg-green-600 text-sm"
                          >
                            Godkänn
                          </button>
                          <button
                            onClick={() => handleRejectAbsence(absence.id)}
                            disabled={busyAbsenceRows.includes(absence.id)}
                            className="px-3 py-1 bg-red-500 text-white rounded-md hover:bg-red-600 text-sm"
                          >
                            Avvisa
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Approved absences */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold text-gray-800 mb-3">
              Godkända ({approvedAbsences.length})
            </h3>
            {approvedAbsences.length === 0 ? (
              <p className="text-gray-400 text-sm">Inga godkända anmälningar</p>
            ) : (
              <div className="space-y-2">
                {approvedAbsences.map(absence => {
                  const employee = employees.find(e => e.id === absence.employee_id);
                  return (
                    <div key={absence.id} className="border border-green-200 bg-green-50 rounded-lg p-4">
                      <div className="font-medium">{employee?.name || 'Okänd anställd'}</div>
                      <div className="text-sm text-gray-600">
                        {new Date(absence.start_date).toLocaleDateString('sv-SE')} - {new Date(absence.end_date).toLocaleDateString('sv-SE')}
                      </div>
                      <div className="text-sm text-gray-600">
                        Typ: {absence.type === 'sick' ? 'Sjuk' : absence.type === 'vacation' ? 'Semester' : absence.type === 'personal' ? 'Personligt' : 'Annat'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Rejected absences */}
          <div>
            <h3 className="text-lg font-semibold text-gray-800 mb-3">
              Avvisade ({rejectedAbsences.length})
            </h3>
            {rejectedAbsences.length === 0 ? (
              <p className="text-gray-400 text-sm">Inga avvisade anmälningar</p>
            ) : (
              <div className="space-y-2">
                {rejectedAbsences.map(absence => {
                  const employee = employees.find(e => e.id === absence.employee_id);
                  return (
                    <div key={absence.id} className="border border-red-200 bg-red-50 rounded-lg p-4">
                      <div className="font-medium">{employee?.name || 'Okänd anställd'}</div>
                      <div className="text-sm text-gray-600">
                        {new Date(absence.start_date).toLocaleDateString('sv-SE')} - {new Date(absence.end_date).toLocaleDateString('sv-SE')}
                      </div>
                      <div className="text-sm text-gray-600">
                        Typ: {absence.type === 'sick' ? 'Sjuk' : absence.type === 'vacation' ? 'Semester' : absence.type === 'personal' ? 'Personligt' : 'Annat'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </>}
        </div>
      </div>
    );
  };

  // Render my schedule view (for employees)
  const renderMySchedule = () => {
    const mySchedules = staffSchedules.filter(s => s.date >= new Date().toISOString().split('T')[0]);
    const schedulesByDate: { [date: string]: StaffSchedule[] } = {};
    mySchedules.forEach(schedule => {
      if (!schedulesByDate[schedule.date]) {
        schedulesByDate[schedule.date] = [];
      }
      schedulesByDate[schedule.date].push(schedule);
    });

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4 sm:mb-6">Mitt Schema</h2>

          <div className="space-y-4">
            {Object.keys(schedulesByDate).sort().map(date => {
              const daySchedules = schedulesByDate[date];
              const dateObj = new Date(date);
              const dayName = dateObj.toLocaleDateString('sv-SE', { weekday: 'long' });

              return (
                <div key={date} className="border border-gray-200 rounded-lg p-4">
                  <h3 className="font-semibold text-gray-800 mb-3">
                    {dayName} {dateObj.toLocaleDateString('sv-SE', { day: 'numeric', month: 'long' })}
                  </h3>
                  <div className="space-y-2">
                    {daySchedules.map(schedule => (
                      <div key={schedule.id} className="p-3 bg-gray-50 rounded-md">
                        <div className="font-medium">
                          {schedule.start_time} - {schedule.end_time}
                        </div>
                        {schedule.notes && <div className="text-sm text-gray-600">{schedule.notes}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            {Object.keys(schedulesByDate).length === 0 && (
              <p className="text-center text-gray-400 py-8">Inga scheman inplanerade</p>
            )}
          </div>
        </div>

        {/* My Absences Section */}
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 mb-4 sm:mb-6">
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Mina Frånvaroanmälningar</h2>
            <button
              onClick={openAbsenceModal}
              className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark transition-colors text-sm sm:text-base w-full sm:w-auto"
            >
              <FaPlus className="mr-2" /> Anmäl frånvaro
            </button>
          </div>

          {renderAbsenceFeedback()}
          {absenceSaved && <p role="status" className="text-sm text-green-800">{absenceSaved}</p>}
          <div className="space-y-2">
            {(absenceRead === 'ready' ? staffAbsences : []).map(absence => (
              <div
                key={absence.id}
                className={`border rounded-lg p-4 ${absence.status === 'pending' ? 'border-yellow-200 bg-yellow-50' :
                  absence.status === 'approved' ? 'border-green-200 bg-green-50' :
                    'border-red-200 bg-red-50'
                  }`}
              >
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-medium">
                      {new Date(absence.start_date).toLocaleDateString('sv-SE')} - {new Date(absence.end_date).toLocaleDateString('sv-SE')}
                    </div>
                    <div className="text-sm text-gray-600">
                      Typ: {absence.type === 'sick' ? 'Sjuk' : absence.type === 'vacation' ? 'Semester' : absence.type === 'personal' ? 'Personligt' : 'Annat'}
                      {absence.reason && ` | ${absence.reason}`}
                    </div>
                    <div className="text-sm mt-1">
                      <span className={`px-2 py-1 rounded-full text-xs font-semibold ${absence.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                        absence.status === 'approved' ? 'bg-green-100 text-green-800' :
                          'bg-red-100 text-red-800'
                        }`}>
                        {absence.status === 'pending' ? 'Väntar på godkännande' :
                          absence.status === 'approved' ? 'Godkänd' : 'Avvisad'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {absenceRead === 'ready' && staffAbsences.length === 0 && (
              <p className="text-center text-gray-400 py-8">Inga frånvaroanmälningar</p>
            )}
          </div>
        </div>

        {/* Absence Modal */}
        {isAbsenceModalOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <form role="dialog" aria-modal="true" aria-labelledby="absence-dialog-title" autoComplete="off"
              onSubmit={event => { event.preventDefault(); void handleSaveAbsence(); }}
              className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center p-4 sm:p-6 border-b border-gray-200">
                <h3 id="absence-dialog-title" className="text-lg sm:text-xl font-bold">Anmäl frånvaro</h3>
                <button
                  type="button" onClick={closeAbsenceModal}
                  aria-label="Stäng frånvaroformuläret"
                  disabled={isSavingAbsence}
                  className="text-gray-500 hover:text-gray-700"
                >
                  <FaTimes className="text-lg sm:text-xl" />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-4">
                {absenceError && (
                  <div role="alert" className="bg-red-50 border border-red-200 text-red-800 p-3 rounded-md text-sm">
                    {absenceError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="staff-absence-start_date" className="block text-sm font-medium text-gray-700 mb-1">Startdatum *</label>
                    <input
                      type="date"
                      disabled={isSavingAbsence}
                      id="staff-absence-start_date" value={absenceForm.start_date}
                      onChange={(e) => setAbsenceForm({ ...absenceForm, start_date: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="staff-absence-end_date" className="block text-sm font-medium text-gray-700 mb-1">Slutdatum *</label>
                    <input
                      type="date"
                      disabled={isSavingAbsence}
                      id="staff-absence-end_date" value={absenceForm.end_date}
                      onChange={(e) => setAbsenceForm({ ...absenceForm, end_date: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="staff-absence-type" className="block text-sm font-medium text-gray-700 mb-1">Typ *</label>
                  <select
                    disabled={isSavingAbsence}
                      id="staff-absence-type" value={absenceForm.type}
                    onChange={(e) => setAbsenceForm({ ...absenceForm, type: e.target.value as 'sick' | 'vacation' | 'personal' | 'other' })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  >
                    <option value="sick">Sjuk</option>
                    <option value="vacation">Semester</option>
                    <option value="personal">Personligt</option>
                    <option value="other">Annat</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="staff-absence-reason" className="block text-sm font-medium text-gray-700 mb-1">Anledning</label>
                  <textarea
                    disabled={isSavingAbsence}
                      id="staff-absence-reason" value={absenceForm.reason}
                    onChange={(e) => setAbsenceForm({ ...absenceForm, reason: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    rows={3}
                    placeholder="Valfritt. Skriv inte medicinska detaljer."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 p-4 sm:p-6 border-t border-gray-200">
                <button
                  type="button" onClick={closeAbsenceModal}
                  className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
                  disabled={isSavingAbsence}
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark"
                  disabled={isSavingAbsence}
                >
                  {isSavingAbsence ? 'Sparar...' : 'Skicka anmälan'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  };

  // Render my absences view (for employees) - same as renderMySchedule but focused on absences
  const renderMyAbsences = () => {
    return renderMySchedule(); // Same view, just different navigation
  };

  const renderMeetings = () => {
    const handleOpenMeetingModal = (meeting?: Meeting) => {
      if (meeting) {
        setEditingMeeting(meeting);
        setMeetingForm({
          name: meeting.name,
          dogName: meeting.dogName || '',
          phone: meeting.phone || '',
          email: meeting.email || '',
          date: meeting.date,
          time: meeting.time,
        });
      } else {
        setEditingMeeting(null);
        setMeetingForm({
          name: '',
          dogName: '',
          phone: '',
          email: '',
          date: new Date().toISOString().split('T')[0],
          time: '',
        });
      }
      setIsMeetingModalOpen(true);
    };

    const handleSaveMeeting = async () => {
      if (!meetingForm.name || !meetingForm.date || !meetingForm.time) {
        alert('Namn, datum och tid är obligatoriska fält');
        return;
      }

      // Format time to HH:mm (remove seconds if present)
      const formattedTime = formatTime(meetingForm.time);

      try {
        if (editingMeeting) {
          const updated = await updateMeeting(editingMeeting.id, {
            name: meetingForm.name,
            dogName: meetingForm.dogName || undefined,
            phone: meetingForm.phone || undefined,
            email: meetingForm.email || undefined,
            date: meetingForm.date,
            time: formattedTime,
          });
          setMeetings(meetings.map(m => m.id === updated.id ? updated : m));
        } else {
          const newMeeting = await saveMeeting({
            name: meetingForm.name,
            dogName: meetingForm.dogName || undefined,
            phone: meetingForm.phone || undefined,
            email: meetingForm.email || undefined,
            date: meetingForm.date,
            time: formattedTime,
          });
          setMeetings([...meetings, newMeeting]);
        }
        setIsMeetingModalOpen(false);
        setEditingMeeting(null);
      } catch (error) {
        console.error('Error saving meeting:', error);
        alert('Ett fel uppstod när mötet skulle sparas');
      }
    };

    const handleDeleteMeeting = async (id: string) => {
      if (!confirm('Är du säker på att du vill ta bort detta möte?')) return;

      try {
        await deleteMeeting(id);
        setMeetings(meetings.filter(m => m.id !== id));
      } catch (error) {
        console.error('Error deleting meeting:', error);
        alert('Ett fel uppstod när mötet skulle tas bort');
      }
    };

    const upcomingMeetings = meetings
      .filter(m => new Date(m.date + 'T' + m.time) >= new Date())
      .sort((a, b) => {
        const dateCompare = a.date.localeCompare(b.date);
        if (dateCompare !== 0) return dateCompare;
        return a.time.localeCompare(b.time);
      });

    const pastMeetings = meetings
      .filter(m => new Date(m.date + 'T' + m.time) < new Date())
      .sort((a, b) => {
        const dateCompare = b.date.localeCompare(a.date);
        if (dateCompare !== 0) return dateCompare;
        return b.time.localeCompare(a.time);
      });

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">Möten ({meetings.length})</h2>
          {userRole !== 'employee' && (
            <button
              onClick={() => handleOpenMeetingModal()}
              className="flex items-center justify-center bg-primary text-white px-3 sm:px-4 py-2 rounded-md hover:bg-primary-dark text-sm sm:text-base w-full sm:w-auto"
            >
              <FaPlus /> Nytt möte
            </button>
          )}
        </div>

        {/* Upcoming Meetings */}
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-3 sm:mb-4">
            Kommande möten ({upcomingMeetings.length})
          </h3>
          {upcomingMeetings.length === 0 ? (
            <p className="text-gray-500 text-center py-6 sm:py-8 text-sm sm:text-base">Inga kommande möten</p>
          ) : (
            <div className="space-y-2 sm:space-y-3">
              {upcomingMeetings.map((meeting) => {
                const meetingDate = new Date(meeting.date + 'T' + meeting.time);
                return (
                  <div
                    key={meeting.id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-0 p-3 sm:p-4 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex-1 min-w-0 w-full sm:w-auto">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-1">
                        <h4 className="font-semibold text-sm sm:text-base text-gray-900 truncate">{meeting.name}</h4>
                      </div>
                      <div className="text-xs sm:text-sm text-gray-600 space-y-0.5 sm:space-y-1">
                        {meeting.dogName && (
                          <div><span className="font-medium">Hund:</span> {meeting.dogName}</div>
                        )}
                        {meeting.phone && (
                          <div><span className="font-medium">Telefon:</span> {meeting.phone}</div>
                        )}
                        {meeting.email && (
                          <div><span className="font-medium">E-post:</span> <span className="truncate block">{meeting.email}</span></div>
                        )}
                        <div className="font-medium text-primary">
                          {meetingDate.toLocaleDateString('sv-SE')} kl. {formatTime(meeting.time)}
                        </div>
                      </div>
                    </div>
                    {userRole !== 'employee' && (
                      <div className="flex gap-2 w-full sm:w-auto">
                        <button
                          onClick={() => handleOpenMeetingModal(meeting)}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 sm:py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-xs sm:text-sm"
                        >
                          <FaEdit /> <span className="hidden sm:inline">Redigera</span><span className="sm:hidden">Red</span>
                        </button>
                        <button
                          onClick={() => handleDeleteMeeting(meeting.id)}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 sm:py-1 bg-red-500 text-white rounded-md hover:bg-red-600 text-xs sm:text-sm"
                        >
                          <FaTrash /> <span className="hidden sm:inline">Ta bort</span><span className="sm:hidden">Ta bort</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Past Meetings */}
        <div className="bg-white rounded-lg shadow-lg p-3 sm:p-6">
          <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-3 sm:mb-4">
            Tidigare möten ({pastMeetings.length})
          </h3>
          {pastMeetings.length === 0 ? (
            <p className="text-gray-500 text-center py-6 sm:py-8 text-sm sm:text-base">Inga tidigare möten</p>
          ) : (
            <div className="space-y-2 sm:space-y-3 max-h-96 overflow-y-auto">
              {pastMeetings.map((meeting) => {
                const meetingDate = new Date(meeting.date + 'T' + meeting.time);
                return (
                  <div
                    key={meeting.id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-0 p-3 sm:p-4 bg-gray-50 rounded-lg border border-gray-200 opacity-75"
                  >
                    <div className="flex-1 min-w-0 w-full sm:w-auto">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-1">
                        <h4 className="font-semibold text-sm sm:text-base text-gray-700 truncate">{meeting.name}</h4>
                      </div>
                      <div className="text-xs sm:text-sm text-gray-600 space-y-0.5 sm:space-y-1">
                        {meeting.dogName && (
                          <div><span className="font-medium">Hund:</span> {meeting.dogName}</div>
                        )}
                        <div className="font-medium text-gray-500">
                          {meetingDate.toLocaleDateString('sv-SE')} kl. {formatTime(meeting.time)}
                        </div>
                      </div>
                    </div>
                    {userRole !== 'employee' && (
                      <div className="flex gap-2 w-full sm:w-auto">
                        <button
                          onClick={() => handleOpenMeetingModal(meeting)}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 sm:py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-xs sm:text-sm"
                        >
                          <FaEdit /> <span className="hidden sm:inline">Redigera</span><span className="sm:hidden">Red</span>
                        </button>
                        <button
                          onClick={() => handleDeleteMeeting(meeting.id)}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 sm:py-1 bg-red-500 text-white rounded-md hover:bg-red-600 text-xs sm:text-sm"
                        >
                          <FaTrash /> <span className="hidden sm:inline">Ta bort</span><span className="sm:hidden">Ta bort</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Meeting Modal */}
        {isMeetingModalOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-3 sm:mb-4">
                <h3 className="text-lg sm:text-xl font-bold text-gray-900">
                  {editingMeeting ? 'Redigera möte' : 'Nytt möte'}
                </h3>
                <button
                  onClick={() => {
                    setIsMeetingModalOpen(false);
                    setEditingMeeting(null);
                  }}
                  className="text-gray-500 hover:text-gray-700"
                >
                  <FaTimes className="text-lg sm:text-xl" />
                </button>
              </div>

              <div className="space-y-3 sm:space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Namn * <span className="text-red-500">(obligatoriskt)</span>
                  </label>
                  <input
                    type="text"
                    value={meetingForm.name}
                    onChange={(e) => setMeetingForm({ ...meetingForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Hund
                  </label>
                  <input
                    type="text"
                    value={meetingForm.dogName}
                    onChange={(e) => setMeetingForm({ ...meetingForm, dogName: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Telefon
                  </label>
                  <input
                    type="tel"
                    value={meetingForm.phone}
                    onChange={(e) => setMeetingForm({ ...meetingForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    E-post
                  </label>
                  <input
                    type="email"
                    value={meetingForm.email}
                    onChange={(e) => setMeetingForm({ ...meetingForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Dag * <span className="text-red-500">(obligatoriskt)</span>
                  </label>
                  <input
                    type="date"
                    value={meetingForm.date}
                    onChange={(e) => setMeetingForm({ ...meetingForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tid * <span className="text-red-500">(obligatoriskt)</span>
                  </label>
                  <input
                    type="time"
                    value={meetingForm.time}
                    onChange={(e) => setMeetingForm({ ...meetingForm, time: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                    required
                  />
                </div>

              </div>

              <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3 mt-4 sm:mt-6">
                <button
                  onClick={() => {
                    setIsMeetingModalOpen(false);
                    setEditingMeeting(null);
                  }}
                  className="w-full sm:w-auto px-4 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 text-sm sm:text-base"
                >
                  Avbryt
                </button>
                <button
                  onClick={handleSaveMeeting}
                  className="w-full sm:w-auto px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark text-sm sm:text-base"
                >
                  {editingMeeting ? 'Spara ändringar' : 'Skapa möte'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderRequests = (section: RequestSection) => {
    if (!manager) return renderDashboard();
    return (
      <div className="space-y-4">
        {conversionFeedback && (
          <div role={conversionFeedback.error ? 'alert' : 'status'} className="rounded border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900">
            {conversionFeedback.text}{' '}
            <button type="button" className="underline" onClick={() => goToAdmin('customers')}>Öppna Kunder</button>
          </div>
        )}
        <nav aria-label="Typer av förfrågningar" className="flex flex-wrap gap-2 rounded-xl border border-gray-200 bg-white p-2">
          {requestTabs.map(item => (
            <button key={item.id} type="button" aria-current={section === item.id ? 'page' : undefined}
              onClick={() => goToAdmin(item.view)}
              className={`min-h-[2.75rem] rounded-lg px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${section === item.id ? 'bg-blue-100 text-blue-900' : 'text-slate-700 hover:bg-gray-100'}`}>
              {item.title}{item.pending != null && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-700">{item.pending} väntar</span>}
            </button>
          ))}
        </nav>
        {section === 'boarding' && (
          <section aria-label="Kundportalen" className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
            <p className="mb-2 text-sm font-semibold text-slate-700">Kundportalen</p>
            <BookingRequestsTab />
          </section>
        )}
        <section aria-label="Webbformuläret" className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
          <p className="mb-2 text-sm font-semibold text-slate-700">Webbformuläret</p>
          {renderApplications(section)}
        </section>
      </div>
    );
  };

  const renderContent = () => {
    // Redirect platschef away from contracts and statistics
    if (userRole === 'platschef' && (currentView === 'contracts' || currentView === 'statistics')) {
      return renderDashboard();
    }

    switch (currentView) {
      case 'dogs':
        return renderDogs();
      case 'contracts':
        return userRole === 'admin' ? renderContracts() : renderDashboard();
      case 'planning-staffanstorp':
        return renderPlanningStaffanstorp();
      case 'boarding-staffanstorp':
        return renderBoardingStaffanstorp();
      case 'calendar-staffanstorp':
        return renderCalendarStaffanstorp();
      case 'statistics':
        return userRole === 'admin' ? renderStatistics() : renderDashboard();
      case 'settings':
        return (userRole === 'admin' || userRole === 'platschef') ? renderSettings() : renderDashboard();
      case 'applications':
        return renderRequests('daycare');
      case 'other-requests':
        return renderRequests('other');
      case 'meetings':
        return renderMeetings();
      case 'staff-schedules':
        return (userRole === 'admin' || userRole === 'platschef') ? renderStaffSchedules() : renderDashboard();
      case 'staff-absences':
        return (userRole === 'admin' || userRole === 'platschef') ? renderStaffAbsences() : renderDashboard();
      case 'staff-hours':
        return (userRole === 'admin' || userRole === 'platschef') ? renderStaffHours() : renderDashboard();
      case 'my-schedule':
        return renderMySchedule();
      case 'my-absences':
        return renderMyAbsences();
      case 'customers':
        return (userRole === 'admin' || userRole === 'platschef') ? <CustomersTab /> : renderDashboard();
      case 'booking-requests':
        return renderRequests('boarding');
      case 'admin-messages':
        return <MessagesAdminTab />;
      case 'customer-stats':
        return (userRole === 'admin' || userRole === 'platschef') ? <StatsTab /> : renderDashboard();
      case 'today':
        return <TodayAttendanceTab />;
      case 'economy':
        return (userRole === 'admin' || userRole === 'platschef') ? <EconomyTab /> : renderDashboard();
      case 'staffanstorp-hub':
        return renderStaffanstorpHub();
      case 'closures':
        return (userRole === 'admin' || userRole === 'platschef') ? <ClosuresAdminTab /> : renderDashboard();
      case 'capacity':
        return (userRole === 'admin' || userRole === 'platschef') ? <CapacityTab /> : renderDashboard();
      default:
        return renderDashboard();
    }
  };

  const renderContractForm = () => (
    <form className="space-y-4 sm:space-y-6" onSubmit={(e) => e.preventDefault()}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold mb-3 sm:mb-4 border-b pb-2">Contract Type</h2>
          <div className="mb-3 sm:mb-4">
            <label htmlFor="contractType" className="block text-sm font-medium text-gray-700 mb-1">Contract Type</label>
            <select
              id="contractType"
              name="contractType"
              value={contractData.contractType}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
            >
              <option value="daycare">Hunddagis (Full-time)</option>
              <option value="partTime">Hunddagis (Part-time)</option>
              <option value="boarding">Hundpensionat</option>
              <option value="socialWalk">Social Promenad</option>
              <option value="singleDay">Enstaka Dag</option>
            </select>
          </div>

          {(contractData.contractType === 'daycare' || contractData.contractType === 'partTime') && (
            <div className="mb-4 space-y-3 rounded border border-gray-200 p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={!!contractData.fixedDaycareDraft}
                  onChange={e => setContractData(previous => ({ ...previous, fixedDaycareDraft: e.target.checked }))} />
                Tidsbegränsat dagisavtal
              </label>
              {isFixedDaycare(contractData) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" checked={!!contractData.useExistingProvider}
                      onChange={e => setContractData(previous => ({ ...previous, useExistingProvider: e.target.checked }))} />
                    Använd ordinarie bolagsuppgifter och adress
                  </label>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" checked={!contractData.omitDraftMark}
                      onChange={e => setContractData(previous => ({ ...previous, omitDraftMark: !e.target.checked }))} />
                    Märk PDF som utkast
                  </label>
                  {!contractData.useExistingProvider && (
                    <div className="space-y-2 sm:col-span-2">
                      <label className="block text-sm">Avtalspart (företagsnamn)
                        <input type="text" name="providerName" value={contractData.providerName || ''}
                          onChange={handleInputChange} className="block w-full rounded border p-2" />
                      </label>
                      <label className="block text-sm">Avtalspartens organisationsnummer
                        <input type="text" name="providerRegistration" value={contractData.providerRegistration || ''}
                          onChange={handleInputChange} className="block w-full rounded border p-2" />
                      </label>
                      <label className="block text-sm">Undertecknare för hunddagiset
                        <input type="text" name="providerSigner" value={contractData.providerSigner || ''}
                          onChange={handleInputChange} className="block w-full rounded border p-2" />
                      </label>
                      <label className="block text-sm">Hunddagisets besöksadress
                        <input type="text" name="providerVisitAddress" value={contractData.providerVisitAddress || ''}
                          onChange={handleInputChange} className="block w-full rounded border p-2" />
                      </label>
                    </div>
                  )}
                  <label className="text-sm">Inskolningsstart
                    <input type="date" name="onboardingStart" value={contractData.onboardingStart || ''}
                      onChange={handleInputChange} className="block w-full rounded border p-2" />
                  </label>
                  <label className="text-sm">Inskolningsavgift (SEK totalt)
                    <input type="text" inputMode="decimal" name="onboardingFee" value={contractData.onboardingFee || ''}
                      onChange={handleInputChange} className="block w-full rounded border p-2" />
                  </label>
                </div>
              )}
            </div>
          )}

          {contractData.contractType === 'partTime' && (
            <div className="mb-3 sm:mb-4">
              <label htmlFor="daysPerWeek" className="block text-sm font-medium text-gray-700 mb-1">Days Per Week</label>
              <input
                type="text"
                id="daysPerWeek"
                name="daysPerWeek"
                value={contractData.daysPerWeek}
                onChange={handleInputChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
                placeholder="e.g., 2-3"
              />
            </div>
          )}

          <div className="mb-3 sm:mb-4">
            <label htmlFor="price" className="block text-sm font-medium text-gray-700 mb-1">Price (SEK)</label>
            <input
              type="text"
              id="price"
              name="price"
              value={contractData.price}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., 2500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="mb-3 sm:mb-4">
              <label htmlFor="startDate" className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
              <input
                type="date"
                id="startDate"
                name="startDate"
                value={contractData.startDate}
                onChange={handleInputChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              />
            </div>

            <div className="mb-3 sm:mb-4">
              <label htmlFor="endDate" className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
              <input
                type="date"
                id="endDate"
                name="endDate"
                value={contractData.endDate}
                onChange={handleInputChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              />
            </div>
          </div>
        </div>

        <div>
          <h2 className="text-lg sm:text-xl font-semibold mb-3 sm:mb-4 border-b pb-2">Owner Information</h2>
          <div className="mb-3 sm:mb-4">
            <label htmlFor="customerName" className="block text-sm font-medium text-gray-700 mb-1">Customer Name</label>
            <input
              type="text"
              id="customerName"
              name="customerName"
              value={contractData.customerName}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Tina Eriksson"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="customerAddress" className="block text-sm font-medium text-gray-700 mb-1">Address</label>
            <input
              type="text"
              id="customerAddress"
              name="customerAddress"
              value={contractData.customerAddress}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Storabackegatan 15d"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="customerCity" className="block text-sm font-medium text-gray-700 mb-1">City</label>
            <input
              type="text"
              id="customerCity"
              name="customerCity"
              value={contractData.customerCity}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Staffanstorp"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="personalNumber" className="block text-sm font-medium text-gray-700 mb-1">Personal Number</label>
            <input
              type="text"
              id="personalNumber"
              name="personalNumber"
              value={contractData.personalNumber}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., 19711216-3907"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="customerPhone" className="block text-sm font-medium text-gray-700 mb-1">Telefon</label>
            <input
              type="tel"
              id="customerPhone"
              name="customerPhone"
              value={contractData.customerPhone}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., 070-123 45 67"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="customerEmail" className="block text-sm font-medium text-gray-700 mb-1">E-post</label>
            <input
              type="email"
              id="customerEmail"
              name="customerEmail"
              value={contractData.customerEmail}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., namn@example.com"
            />
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-lg sm:text-xl font-semibold mb-3 sm:mb-4 border-b pb-2">Hundinformation</h2>

        {/* Dog Selection - Searchable Dropdown */}
        <div className="mb-4 relative contract-dog-dropdown">
          <label htmlFor="selectedDogForContract" className="block text-sm font-medium text-gray-700 mb-1">
            Välj hund (för att autofylla fält)
          </label>
          <div className="relative">
            <div
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-primary focus-within:border-primary cursor-pointer bg-white flex items-center justify-between"
              onClick={() => setIsContractDogDropdownOpen(!isContractDogDropdownOpen)}
            >
              <span className={selectedDogForContract ? "text-gray-900" : "text-gray-500"}>
                {selectedDogForContract ? (
                  `${dogs.find(d => d.id === selectedDogForContract)?.name} - ${dogs.find(d => d.id === selectedDogForContract)?.owner}`
                ) : (
                  '-- Välj hund --'
                )}
              </span>
              <svg
                className={`w-5 h-5 text-gray-400 transition-transform ${isContractDogDropdownOpen ? 'transform rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
            {isContractDogDropdownOpen && (
              <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-80 overflow-hidden">
                <div className="p-2 border-b border-gray-200">
                  <input
                    type="text"
                    placeholder="Sök på hund eller ägare namn..."
                    value={contractDogSearch}
                    onChange={(e) => setContractDogSearch(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                    autoFocus
                  />
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {dogs
                    .filter(dog => {
                      const matchesActive = dog.isActive !== false;
                      const matchesSearch = !contractDogSearch.trim() ||
                        dog.name.toLowerCase().includes(contractDogSearch.toLowerCase()) ||
                        dog.owner.toLowerCase().includes(contractDogSearch.toLowerCase());
                      return matchesActive && matchesSearch;
                    })
                    .map(dog => (
                      <div
                        key={dog.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDogForContract(dog.id);
                          setContractData({
                            ...contractData,
                            customerName: dog.owner,
                            customerAddress: dog.ownerAddress || '',
                            customerCity: dog.ownerCity || '',
                            personalNumber: dog.ownerPersonalNumber || '',
                            customerPhone: contractData.customerPhone || dog.phone || '',
                            customerEmail: contractData.customerEmail || dog.email || '',
                            dogName: dog.name,
                            dogBreed: dog.breed,
                            dogAge: dog.age,
                            chipNumber: dog.chipNumber || '',
                            dogGender: dog.gender || '',
                            dogBirthDate: dog.birthDate || '',
                            dogInsuranceCompany: dog.insuranceCompany || '',
                            dogInsuranceNumber: dog.insuranceNumber || ''
                          });
                          setIsContractDogDropdownOpen(false);
                          setContractDogSearch('');
                        }}
                        className={`px-3 py-2 hover:bg-gray-100 cursor-pointer ${selectedDogForContract === dog.id ? 'bg-blue-50' : ''
                          }`}
                      >
                        {dog.name} - {dog.owner}
                      </div>
                    ))}
                  {dogs.filter(dog => {
                    const matchesActive = dog.isActive !== false;
                    const matchesSearch = !contractDogSearch.trim() ||
                      dog.name.toLowerCase().includes(contractDogSearch.toLowerCase()) ||
                      dog.owner.toLowerCase().includes(contractDogSearch.toLowerCase());
                    return matchesActive && matchesSearch;
                  }).length === 0 && (
                      <div className="px-3 py-2 text-sm text-gray-500">
                        Inga hundar matchar sökningen
                      </div>
                    )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogName" className="block text-sm font-medium text-gray-700 mb-1">Hundens namn</label>
            <input
              type="text"
              id="dogName"
              name="dogName"
              value={contractData.dogName}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Morris"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogBreed" className="block text-sm font-medium text-gray-700 mb-1">Dog Breed</label>
            <input
              type="text"
              id="dogBreed"
              name="dogBreed"
              value={contractData.dogBreed}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Labradoodle"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogAge" className="block text-sm font-medium text-gray-700 mb-1">Dog Age (years)</label>
            <input
              type="text"
              id="dogAge"
              name="dogAge"
              value={contractData.dogAge}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., 10"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="chipNumber" className="block text-sm font-medium text-gray-700 mb-1">Microchip/Tattoo Number</label>
            <input
              type="text"
              id="chipNumber"
              name="chipNumber"
              value={contractData.chipNumber}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., 941000016851106"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogGender" className="block text-sm font-medium text-gray-700 mb-1">Kön</label>
            <input
              type="text"
              id="dogGender"
              name="dogGender"
              value={contractData.dogGender}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Hane / Tik"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogBirthDate" className="block text-sm font-medium text-gray-700 mb-1">Födelsedatum</label>
            <input
              type="date"
              id="dogBirthDate"
              name="dogBirthDate"
              value={contractData.dogBirthDate}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogInsuranceCompany" className="block text-sm font-medium text-gray-700 mb-1">Försäkringsbolag</label>
            <input
              type="text"
              id="dogInsuranceCompany"
              name="dogInsuranceCompany"
              value={contractData.dogInsuranceCompany}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., Agria"
            />
          </div>

          <div className="mb-3 sm:mb-4">
            <label htmlFor="dogInsuranceNumber" className="block text-sm font-medium text-gray-700 mb-1">Försäkringsnummer</label>
            <input
              type="text"
              id="dogInsuranceNumber"
              name="dogInsuranceNumber"
              value={contractData.dogInsuranceNumber}
              onChange={handleInputChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-primary focus:border-primary text-sm sm:text-base"
              placeholder="e.g., 12345678"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-center mt-6 sm:mt-8">
        <button
          type="button"
          onClick={generatePDF}
          className="flex items-center justify-center bg-primary text-white py-2 sm:py-3 px-4 sm:px-6 rounded-md hover:bg-primary-dark transition-colors text-base sm:text-lg w-full sm:w-auto"
        >
          <FaFilePdf className="mr-2" /> Generera kontrakt PDF
        </button>
      </div>
    </form>
  );

  const viewTitles: Record<AdminView, string> = {
    dashboard: 'Clever Dog · Översikt', dogs: 'Hundar', contracts: 'Kontrakt',
    'planning-staffanstorp': 'Boxplanering', 'boarding-staffanstorp': 'Pensionat', 'calendar-staffanstorp': 'Kalender',
    statistics: 'Statistik och inkomst', settings: 'Inställningar', applications: 'Förfrågningar', meetings: 'Möten',
    'staff-schedules': 'Personalschema', 'staff-absences': 'Frånvaro', 'staff-hours': 'Schemalagda timmar',
    'my-schedule': 'Mitt schema', 'my-absences': 'Min frånvaro', customers: 'Kunder', 'booking-requests': 'Förfrågningar', 'other-requests': 'Förfrågningar',
    'admin-messages': 'Meddelanden', 'customer-stats': 'Kundstatistik', today: 'Idag · incheckning', economy: 'Ekonomi',
    'staffanstorp-hub': 'Planering', closures: 'Stängda dagar', capacity: 'Kapacitet',
  };
  const shortcuts: { label: string; view: AdminView; subTab?: StaffanstorpSubTab; count?: number }[] = [
    { label: 'Översikt', view: 'dashboard' },
    { label: 'Idag', view: 'today' },
    { label: 'Planering', view: 'staffanstorp-hub', subTab: 'daycare-week' },
    ...(manager ? [
      { label: 'Förfrågningar', view: 'applications', count: totalPending || undefined } as const,
      { label: 'Kunder', view: 'customers' } as const,
    ] : [{ label: 'Mitt schema', view: 'my-schedule' } as const]),
  ];

  return (
    <div className="min-h-screen bg-gray-100 p-2 sm:p-4 lg:p-6">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 lg:px-6">
        <header className="sticky top-0 z-30 mb-4 rounded-b-xl border border-gray-200 bg-white px-3 py-2 shadow-sm sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h1 className="min-w-0 text-lg font-bold leading-tight text-slate-900 sm:text-2xl">{viewTitles[currentView]}</h1>
            <button type="button" onClick={handleLogout} className="flex min-h-[2.75rem] shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
              <FaSignOutAlt aria-hidden="true" /> Logga ut
            </button>
          </div>
          <nav aria-label="Snabbnavigation" className="mt-1 flex flex-wrap gap-1">
            {shortcuts.map(item => {
              const active = item.view === currentView || (item.view === 'applications' && inRequestsHub);
              return (
              <button key={item.view} type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => goToAdmin(item.view, item.subTab)}
                className={`inline-flex min-h-[2.75rem] items-center gap-1 rounded-lg px-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 sm:px-3 ${active ? 'bg-blue-100 text-blue-900' : 'text-slate-700 hover:bg-gray-100'}`}>
                {item.label}{item.count != null && <span className="rounded-full bg-amber-100 px-1.5 text-xs text-amber-900">{item.count}</span>}
              </button>
              );
            })}
          </nav>
        </header>

        {renderContent()}
      </div>

      {/* Boarding Modal - Global, should appear in all views */}
      {isBoardingModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl p-4 sm:p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-3 sm:mb-4">
              <h3 className="text-lg sm:text-xl font-bold">{editingBoardingRecord ? 'Redigera hundpensionat' : 'Lägg till hundpensionat'}</h3>
              <button
                onClick={() => {
                  setIsBoardingModalOpen(false);
                  setBoardingDogSearch(''); // Clear search when closing
                  setIsBoardingDogDropdownOpen(false); // Close dropdown when closing modal
                }}
                className="text-gray-500 hover:text-gray-900 text-lg sm:text-xl"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              <div className="md:col-span-2 relative boarding-dog-dropdown">
                <label className="block text-sm font-medium text-gray-700 mb-1">Välj hund *</label>
                <div className="relative">
                  <div
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-primary focus-within:border-primary cursor-pointer bg-white flex items-center justify-between text-sm sm:text-base"
                    onClick={() => setIsBoardingDogDropdownOpen(!isBoardingDogDropdownOpen)}
                  >
                    <span className={`truncate ${selectedDogForBoarding ? "text-gray-900" : "text-gray-500"}`}>
                      {selectedDogForBoarding ? (
                        `${dogs.find(d => d.id === selectedDogForBoarding)?.name} - ${dogs.find(d => d.id === selectedDogForBoarding)?.owner}`
                      ) : (
                        '-- Välj hund --'
                      )}
                    </span>
                    <svg
                      className={`w-5 h-5 text-gray-400 transition-transform flex-shrink-0 ml-2 ${isBoardingDogDropdownOpen ? 'transform rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                  {isBoardingDogDropdownOpen && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-80 overflow-hidden">
                      <div className="p-2 border-b border-gray-200">
                        <input
                          type="text"
                          placeholder="Sök på hund eller ägare namn..."
                          value={boardingDogSearch}
                          onChange={(e) => setBoardingDogSearch(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm sm:text-base"
                          autoFocus
                        />
                      </div>
                      <div className="max-h-64 overflow-y-auto">
                        {dogs
                          .filter(dog => {
                            const matchesActive = dog.isActive !== false;
                            const matchesSearch = !boardingDogSearch.trim() ||
                              dog.name.toLowerCase().includes(boardingDogSearch.toLowerCase()) ||
                              dog.owner.toLowerCase().includes(boardingDogSearch.toLowerCase());
                            return matchesActive && matchesSearch;
                          })
                          .map(dog => (
                            <div
                              key={dog.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDogForBoarding(dog.id);
                                setIsBoardingDogDropdownOpen(false);
                                setBoardingDogSearch('');
                              }}
                              className={`px-3 py-2 hover:bg-gray-100 cursor-pointer text-sm sm:text-base ${selectedDogForBoarding === dog.id ? 'bg-blue-50' : ''}`}
                            >
                              {dog.name} - {dog.owner}
                            </div>
                          ))}
                        {boardingDogSearch.trim() && dogs.filter(dog => {
                          const matchesActive = dog.isActive !== false;
                          const matchesSearch = dog.name.toLowerCase().includes(boardingDogSearch.toLowerCase()) ||
                            dog.owner.toLowerCase().includes(boardingDogSearch.toLowerCase());
                          return matchesActive && matchesSearch;
                        }).length === 0 && (
                            <div className="px-3 py-2 text-xs sm:text-sm text-gray-500">
                              Inga hundar matchar sökningen
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Startdatum *</label>
                <input
                  type="date"
                  value={boardingForm.startDate}
                  onChange={(e) => setBoardingForm({ ...boardingForm, startDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm sm:text-base"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Slutdatum *</label>
                <input
                  type="date"
                  value={boardingForm.endDate}
                  onChange={(e) => setBoardingForm({ ...boardingForm, endDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm sm:text-base"
                />
              </div>
            </div>

            {/* Expected Cost Calculation */}
            {boardingForm.startDate && boardingForm.endDate && (
              <div className="mt-3 sm:mt-4 p-3 sm:p-4 bg-blue-50 border border-blue-200 rounded-md">
                <h4 className="text-xs sm:text-sm font-semibold text-gray-800 mb-2">Prisuppskattning · per natt, hämtdagen ej med</h4>
                {(() => {
                  const cost = estimateBoarding(
                    boardingForm.startDate,
                    boardingForm.endDate
                  );
                  const prices = PRICES;

                  return (
                    <div className="space-y-1 text-xs sm:text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Ordinarie pris ({cost.regularDays} nätter):</span>
                        <span className="font-medium">{cost.regularDays} × {prices.boarding} kr = {cost.regularCost.toLocaleString('sv-SE')} kr</span>
                      </div>
                      {cost.redDays > 0 && (
                        <div className="flex justify-between text-red-600">
                          <span>Helgpris ({cost.redDays} nätter):</span>
                          <span className="font-medium">{cost.redDays} × {prices.boardingHoliday} kr = {cost.redDaysCost.toLocaleString('sv-SE')} kr</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-blue-200">
                        <span className="font-semibold text-gray-800">Totalt:</span>
                        <span className="font-bold text-base sm:text-lg text-blue-600">{cost.total.toLocaleString('sv-SE')} kr</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="mt-3 sm:mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">Anteckningar</label>
              <textarea
                value={boardingForm.notes}
                onChange={(e) => setBoardingForm({ ...boardingForm, notes: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm sm:text-base"
                rows={3}
                placeholder="Extra information om pensionatet..."
              />
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-2 mt-4 sm:mt-6">
              <button
                onClick={() => {
                  setIsBoardingModalOpen(false);
                  setBoardingDogSearch('');
                  setIsBoardingDogDropdownOpen(false);
                }}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 text-sm sm:text-base"
              >
                Avbryt
              </button>
              <button
                onClick={() => saveBoardingRecord()}
                className="w-full sm:w-auto px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark text-sm sm:text-base"
              >
                {editingBoardingRecord ? 'Uppdatera' : 'Spara'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dog Modal - Global, should appear in all views */}
      {isDogModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-gray-200">
              <h3 className="text-lg sm:text-xl font-bold">
                {(userRole === 'employee') ? 'Visa hundinformation' : (editingDog ? 'Redigera hund' : 'Lägg till hund')}
              </h3>
              <button
                onClick={() => setIsDogModalOpen(false)}
                className="text-gray-500 hover:text-gray-900 text-lg sm:text-xl"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-4 sm:p-6">
              {userRole === 'employee' && (
                <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md">
                  <p className="text-xs sm:text-sm text-yellow-800">
                    Du har endast läsbehörighet. Du kan inte redigera eller lägga till hundar.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hundens namn *</label>
                  <input
                    type="text"
                    value={dogForm.name}
                    onChange={(e) => setDogForm({ ...dogForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., Morris"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ras</label>
                  <input
                    type="text"
                    value={dogForm.breed}
                    onChange={(e) => setDogForm({ ...dogForm, breed: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., Labradoodle"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ålder</label>
                  <input
                    type="text"
                    value={dogForm.age}
                    onChange={(e) => setDogForm({ ...dogForm, age: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., 3"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ägare *</label>
                  {userRole === 'employee' ? (
                    <input
                      type="text"
                      value={dogForm.owner}
                      readOnly
                      className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50"
                    />
                  ) : (
                    <OwnerInput
                      value={dogForm.owner}
                      customerId={dogForm.ownerCustomerId}
                      onChange={(name, id) => setDogForm({ ...dogForm, owner: name, ownerCustomerId: id })}
                      emailHint={dogForm.email}
                    />
                  )}
                  {linkedCustomers.length > 1 && (
                    <div className="mt-1 text-sm text-gray-500">
                      <strong>Alla ägare:</strong>{' '}
                      {linkedCustomers.map(c => c.name).join(', ')}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Telefonnummer</label>
                  <input
                    type="text"
                    value={dogForm.phone}
                    onChange={(e) => setDogForm({ ...dogForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., 070-123 45 67"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">E-post</label>
                  <input
                    type="email"
                    value={dogForm.email}
                    onChange={(e) => setDogForm({ ...dogForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., agare@example.com"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Chipnummer</label>
                  <input
                    type="text"
                    value={dogForm.chipNumber}
                    onChange={(e) => setDogForm({ ...dogForm, chipNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., 941000016851106"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kön</label>
                  <input
                    type="text"
                    value={dogForm.gender}
                    onChange={(e) => setDogForm({ ...dogForm, gender: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., Hane / Tik"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Födelsedatum</label>
                  <input
                    type="date"
                    value={dogForm.birthDate}
                    onChange={(e) => setDogForm({ ...dogForm, birthDate: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Försäkringsbolag</label>
                  <input
                    type="text"
                    value={dogForm.insuranceCompany}
                    onChange={(e) => setDogForm({ ...dogForm, insuranceCompany: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., Agria"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Försäkringsnummer</label>
                  <input
                    type="text"
                    value={dogForm.insuranceNumber}
                    onChange={(e) => setDogForm({ ...dogForm, insuranceNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., 12345678"
                    disabled={userRole === 'employee'}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Typ</label>
                  <select
                    value={dogForm.type}
                    onChange={(e) => setDogForm({ ...dogForm, type: e.target.value as 'fulltime' | 'parttime-3' | 'parttime-2' | 'singleDay' | 'boarding' | '' })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    disabled={userRole === 'employee'}
                  >
                    <option value="">Välj typ</option>
                    <option value="fulltime">Heltid</option>
                    <option value="parttime-3">Deltid 3 dagar</option>
                    <option value="parttime-2">Deltid 2 dagar</option>
                    <option value="singleDay">Enstaka dag</option>
                    <option value="boarding">Hundpensionat</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dogForm.isActive}
                      onChange={(e) => setDogForm({ ...dogForm, isActive: e.target.checked })}
                      className="w-4 h-4 text-blue-600 rounded"
                      disabled={userRole === 'employee'}
                    />
                    <span className="text-sm text-gray-700">
                      Aktiv hund
                    </span>
                  </label>
                  <p className="text-xs text-gray-500 mt-1 ml-6">
                    Inaktiva hundar visas inte i planering och listor, men kan användas i statistik.
                  </p>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">Anteckningar</label>
                <textarea
                  value={dogForm.notes}
                  onChange={(e) => setDogForm({ ...dogForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  rows={3}
                  placeholder="Extra information om hunden..."
                  disabled={userRole === 'employee'}
                />
              </div>

              {/* Contract Information Section */}
              <div className="mt-6 border-t pt-4">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">Kontraktinformation</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Ägares adress</label>
                    <input
                      type="text"
                      value={dogForm.ownerAddress}
                      onChange={(e) => setDogForm({ ...dogForm, ownerAddress: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                      placeholder="e.g., Storgatan 123"
                      disabled={userRole === 'employee'}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Ägares stad</label>
                    <input
                      type="text"
                      value={dogForm.ownerCity}
                      onChange={(e) => setDogForm({ ...dogForm, ownerCity: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                      placeholder="e.g., Staffanstorp"
                      disabled={userRole === 'employee'}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Ägares personnummer</label>
                    <input
                      type="text"
                      value={dogForm.ownerPersonalNumber}
                      onChange={(e) => setDogForm({ ...dogForm, ownerPersonalNumber: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                      placeholder="e.g., 199001011234"
                      disabled={userRole === 'employee'}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 p-6 border-t border-gray-200">
              <button
                onClick={() => setIsDogModalOpen(false)}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
              >
                {userRole === 'employee' ? 'Stäng' : 'Avbryt'}
              </button>
              {userRole === 'admin' && (
                <button
                  onClick={saveDog}
                  className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark"
                >
                  Spara
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Copy Planning Modal */}
      {isCopyModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-md">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold">Kopiera planering</h3>
              <button
                onClick={() => setIsCopyModalOpen(false)}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-sm text-gray-600 mb-4">
                  Välj vilken planering du vill kopiera från:
                </p>

                <div className="space-y-2">
                  <button
                    onClick={() => {
                      const sourceDate = shiftPlanningDate(currentPlanningDate, -1);
                      copyPlanningFromDate(sourceDate, copyIncludeBoarding);
                    }}
                    className="w-full px-4 py-3 bg-blue-100 text-blue-800 rounded-lg hover:bg-blue-200 transition-colors text-left"
                  >
                    <div className="font-semibold">Från dagen innan</div>
                    <div className="text-sm text-gray-600">
                      {formatPlanningDate(shiftPlanningDate(currentPlanningDate, -1))}
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      const sourceDate = shiftPlanningDate(currentPlanningDate, -7);
                      copyPlanningFromDate(sourceDate, copyIncludeBoarding);
                    }}
                    className="w-full px-4 py-3 bg-green-100 text-green-800 rounded-lg hover:bg-green-200 transition-colors text-left"
                  >
                    <div className="font-semibold">Från samma veckodag förra veckan</div>
                    <div className="text-sm text-gray-600">
                      {formatPlanningDate(shiftPlanningDate(currentPlanningDate, -7))}
                    </div>
                  </button>

                  <div className="px-4 py-3 bg-purple-50 border-2 border-purple-200 rounded-lg">
                    <div className="font-semibold text-purple-800 mb-2">Från valt datum</div>
                    <input
                      type="date"
                      value={customCopyDate}
                      onChange={(e) => setCustomCopyDate(e.target.value)}
                      className="w-full px-3 py-2 border border-purple-300 rounded-md text-purple-800 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      max={shiftPlanningDate(currentPlanningDate, -1)}
                    />
                    <button
                      onClick={() => {
                        if (!customCopyDate) {
                          alert('Välj ett datum att kopiera från');
                          return;
                        }
                        copyPlanningFromDate(customCopyDate, copyIncludeBoarding);
                      }}
                      disabled={!customCopyDate}
                      className="w-full mt-2 px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
                    >
                      Kopiera från detta datum
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t pt-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyIncludeBoarding}
                    onChange={(e) => setCopyIncludeBoarding(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded"
                  />
                  <span className="text-sm text-gray-700">
                    Inkludera hundpensionat planeringar
                  </span>
                </label>
                <p className="text-xs text-gray-500 mt-2 ml-6">
                  Om avmarkerat kopieras endast vanlig planering, inga hundpensionat-hundar kopieras.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setIsCopyModalOpen(false)}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
              >
                Avbryt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Modal - Global, should appear in all views */}
      {isEmployeeModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-gray-200">
              <h3 className="text-lg sm:text-xl font-bold">
                {editingEmployee ? 'Redigera anställd' : 'Lägg till anställd'}
              </h3>
              <button
                onClick={() => {
                  setIsEmployeeModalOpen(false);
                  setEmployeeForm({
                    name: '',
                    email: '',
                    phone: '',
                    role: 'employee',
                    position: '',
                    hire_date: '',
                    notes: '',
                    password: '',
                  });
                  setEmployeeError('');
                }}
                className="text-gray-500 hover:text-gray-900 text-lg sm:text-xl"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-4 sm:p-6">
              {employeeError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
                  <p className="text-sm text-red-800">{employeeError}</p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Namn *</label>
                  <input
                    type="text"
                    value={employeeForm.name}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., Anna Andersson"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">E-postadress *</label>
                  <input
                    type="email"
                    value={employeeForm.email}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., anna@example.com"
                    disabled={!!editingEmployee}
                  />
                  {editingEmployee && (
                    <p className="text-xs text-gray-500 mt-1">E-postadress kan inte ändras</p>
                  )}
                </div>

                {/* Password field - only for admin when creating new employee */}
                {userRole === 'admin' && !editingEmployee && (
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Lösenord (valfritt)
                    </label>
                    <input
                      type="password"
                      value={employeeForm.password}
                      onChange={(e) => setEmployeeForm({ ...employeeForm, password: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md"
                      placeholder="Lämna tomt för att skicka inbjudningsmail"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Lämna tomt → användaren får ett mail och sätter sitt eget lösenord.
                      Fyll i → kontot är klart direkt med detta lösenord (för testkonton).
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Telefon</label>
                  <input
                    type="text"
                    value={employeeForm.phone}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., 070-123 45 67"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Roll</label>
                  <select
                    value={employeeForm.role}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, role: e.target.value as 'admin' | 'employee' | 'platschef' })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    disabled={!!editingEmployee && editingEmployee.role === 'admin' && userRole !== 'admin'}
                  >
                    {userRole === 'admin' && (
                      <option value="admin">Admin</option>
                    )}
                    <option value="employee">Anställd</option>
                    <option value="platschef">Platschef</option>
                  </select>
                  {editingEmployee && editingEmployee.role === 'admin' && userRole !== 'admin' && (
                    <p className="text-xs text-gray-500 mt-1">Endast admin kan ändra admin-roller</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Position</label>
                  <input
                    type="text"
                    value={employeeForm.position}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, position: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    placeholder="e.g., Hundvårdare"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Anställningsdatum</label>
                  <input
                    type="date"
                    value={employeeForm.hire_date}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, hire_date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Anteckningar</label>
                  <textarea
                    value={employeeForm.notes}
                    onChange={(e) => setEmployeeForm({ ...employeeForm, notes: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md"
                    rows={3}
                    placeholder="Extra information om anställd..."
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 p-6 border-t border-gray-200">
              <button
                onClick={() => {
                  setIsEmployeeModalOpen(false);
                  setEmployeeForm({
                    name: '',
                    email: '',
                    phone: '',
                    role: 'employee',
                    position: '',
                    hire_date: '',
                    notes: '',
                    password: '',
                  });
                  setEmployeeError('');
                }}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
                disabled={isSavingEmployee}
              >
                Avbryt
              </button>
              <button
                onClick={handleSaveEmployee}
                className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark"
                disabled={isSavingEmployee}
              >
                {isSavingEmployee ? 'Sparar...' : editingEmployee ? 'Uppdatera' : 'Spara'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPage; 
