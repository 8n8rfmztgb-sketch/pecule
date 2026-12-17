import {
  Activity, AlarmClock, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, Award, BadgeCheck, Banknote, BarChart3, Bell, BellOff, BellRing,
  Bot, Briefcase, Building2, Bus, CakeSlice, Calculator, Calendar, CalendarClock, CalendarDays, CalendarSearch, Camera, Car, ChartPie, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleEllipsis, CircleHelp, Clock, Cloud, CloudOff, Coffee, Coins, Copy, CreditCard, Crown, Database, Download, Dumbbell,
  Eye, EyeOff, FileUp, Filter, Fingerprint, Flame, Gamepad2, Gauge, Gift, Globe, GraduationCap, HandCoins, HeartPulse, History, Home, Hourglass, House, Info, KeyRound,
  Landmark, Laptop, Layers, Leaf, LineChart, Link2, Loader2, Lock, LogIn, LogOut, Mail, Medal, Menu, MessageCircle, Minus, Moon, MoreHorizontal, Mountain, Music, NotebookPen,
  Palette, PartyPopper, PawPrint, Pencil, PiggyBank, Plane, Plus, Radar, Receipt, RefreshCw, Repeat, Rocket, RotateCcw, Save, ScanSearch, Search, Send, Settings, Shield,
  ShieldCheck, ShoppingBag, ShoppingCart, SlidersHorizontal, Smartphone, Sparkles, Star, Sun, Target, Trash2, TrendingDown, TrendingUp, TriangleAlert, Trophy, Tv, Undo2, Upload,
  User, Utensils, Wallet, WalletCards, Wifi, WifiOff, X, Zap, Shirt, Baby, Bike, Book, Brush, Hammer, Heart, Pizza, Scissors, Ticket, Train, Wrench,
  CloudLightning, ThumbsUp, ThumbsDown, Meh, Share2, PackageOpen, Stethoscope, ShieldQuestion, Scale, FileText, ScanLine, LoaderCircle, LayoutGrid,
  type LucideIcon, type LucideProps,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  Activity, AlarmClock, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, Award, BadgeCheck, Banknote, BarChart3, Bell, BellOff, BellRing,
  Bot, Briefcase, Building2, Bus, CakeSlice, Calculator, Calendar, CalendarClock, CalendarDays, CalendarSearch, Camera, Car, ChartPie, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleEllipsis, CircleHelp, Clock, Cloud, CloudOff, Coffee, Coins, Copy, CreditCard, Crown, Database, Download, Dumbbell,
  Eye, EyeOff, FileUp, Filter, Fingerprint, Flame, Gamepad2, Gauge, Gift, Globe, GraduationCap, HandCoins, HeartPulse, History, Home, Hourglass, House, Info, KeyRound,
  Landmark, Laptop, Layers, Leaf, LineChart, Link2, Loader2, Lock, LogIn, LogOut, Mail, Medal, Menu, MessageCircle, Minus, Moon, MoreHorizontal, Mountain, Music, NotebookPen,
  Palette, PartyPopper, PawPrint, Pencil, PiggyBank, Plane, Plus, Radar, Receipt, RefreshCw, Repeat, Rocket, RotateCcw, Save, ScanSearch, Search, Send, Settings, Shield,
  ShieldCheck, ShoppingBag, ShoppingCart, SlidersHorizontal, Smartphone, Sparkles, Star, Sun, Target, Trash2, TrendingDown, TrendingUp, TriangleAlert, Trophy, Tv, Undo2, Upload,
  User, Utensils, Wallet, WalletCards, Wifi, WifiOff, X, Zap, Shirt, Baby, Bike, Book, Brush, Hammer, Heart, Pizza, Scissors, Ticket, Train, Wrench,
  CloudLightning, ThumbsUp, ThumbsDown, Meh, Share2, PackageOpen, Stethoscope, ShieldQuestion, Scale, FileText, ScanLine, Loader: LoaderCircle, LayoutGrid,
}

/** Icônes proposées pour les catégories personnalisées */
export const PICKABLE_ICONS = [
  'Utensils', 'Coffee', 'Pizza', 'ShoppingCart', 'ShoppingBag', 'Shirt', 'Bus', 'Train', 'Car', 'Bike', 'Plane', 'Smartphone', 'Laptop', 'Wifi', 'Tv', 'Music',
  'Gamepad2', 'Ticket', 'Dumbbell', 'HeartPulse', 'Heart', 'Baby', 'PawPrint', 'Book', 'GraduationCap', 'Briefcase', 'CakeSlice', 'Brush', 'Scissors', 'Hammer',
  'Wrench', 'House', 'Landmark', 'Gift', 'Repeat', 'Sparkles', 'Mountain', 'Leaf', 'Star', 'CircleEllipsis',
]

export function Icon({ name, ...p }: { name?: string } & LucideProps) {
  const C = (name && ICONS[name]) || CircleEllipsis
  return <C strokeWidth={1.9} {...p} />
}
