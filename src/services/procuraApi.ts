import { DEFAULT_PORTAL_PROFILES, REGISTERED_SUPPLIERS } from '../data/mockData';
import {
  AuditLogEntry,
  CreateRequestPayload,
  LoginResponse,
  PurchaseRequest,
  RequestStatus,
  Supplier,
  SupplierOffer,
  User,
  VerifyOfferPayload
} from '../types/procurement';
import { API_CONFIG, JWT_STORAGE_KEY, apiRequest } from './apiClient';

export interface RequestChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface RequestChatDraft {
  title?: string;
  technicalSpecifications?: string;
  quantity?: number;
  estimatedBudgetUsd?: number;
  targetDeliveryDate?: string;
  businessJustification?: string;
}

export interface RequestChatParseResponse {
  mode: 'collecting' | 'identity' | 'out_of_scope';
  reply: string;
  ready_to_submit: boolean;
  missing_fields: string[];
  draft: RequestChatDraft;
}

export const ProcuraApiService = {
  isLive(): boolean {
    return API_CONFIG.USE_LIVE_API;
  },

  // POST /auth/login (username only, no password)
  async login(username: string, lang?: 'en' | 'ar'): Promise<LoginResponse> {
    const cleanUsername = username.trim().toLowerCase();

    if (!API_CONFIG.USE_LIVE_API) {
      const matched =
        DEFAULT_PORTAL_PROFILES.find(
          (u) => u.email.toLowerCase() === `${cleanUsername}@procura.local`
        ) || null;
      return { user: matched, token: 'local-session-token' };
    }

    const raw = await apiRequest<any>('/auth/login', {
      method: 'POST',
      lang,
      body: JSON.stringify({ username: cleanUsername })
    });

    if (raw?.token) {
      localStorage.setItem(JWT_STORAGE_KEY, raw.token);
    }

    const user: User | null =
      raw?.user ||
      (raw?.token
        ? {
            id: raw.id || `USR-${Date.now()}`,
            name: raw.name || cleanUsername,
            nameAr: raw.name || cleanUsername,
            email: raw.email || `${cleanUsername}@procura.local`,
            role: (raw.role || 'requester') as any,
            department: 'Operations',
            departmentAr: 'العمليات'
          }
        : null);

    return { user, token: raw?.token || '' };
  },

  // POST /auth/register (unique username, no password)
  async register(
    payload: {
      name: string;
      nameAr?: string;
      username: string;
      role: string;
      department?: string;
      departmentAr?: string;
    },
    lang?: 'en' | 'ar'
  ): Promise<LoginResponse> {
    const cleanUsername = payload.username.trim().toLowerCase();

    if (!API_CONFIG.USE_LIVE_API) {
      const mockUser: User = {
        id: `USR-${Date.now()}`,
        name: payload.name,
        nameAr: payload.nameAr || payload.name,
        email: `${cleanUsername}@procura.local`,
        role: payload.role as any,
        department: payload.department || 'Operations',
        departmentAr: payload.departmentAr || 'العمليات'
      };
      return { user: mockUser, token: 'local-session-token' };
    }

    const raw = await apiRequest<any>('/auth/register', {
      method: 'POST',
      lang,
      body: JSON.stringify({
        name: payload.name,
        username: cleanUsername,
        role: payload.role
      })
    });

    if (raw?.token) {
      localStorage.setItem(JWT_STORAGE_KEY, raw.token);
    }

    const user: User | null =
      raw?.user ||
      (raw?.token
        ? {
            id: raw.id || `USR-${Date.now()}`,
            name: raw.name || payload.name,
            nameAr: raw.name || payload.name,
            email: raw.email || `${cleanUsername}@procura.local`,
            role: (raw.role || payload.role) as any,
            department: payload.department || 'Operations',
            departmentAr: payload.departmentAr || 'العمليات'
          }
        : null);

    return { user, token: raw?.token || '' };
  },

  // GET /auth/me (Hydrates current session when JWT exists in localStorage)
  async getCurrentSession(): Promise<User | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    const token = localStorage.getItem(JWT_STORAGE_KEY);
    if (!token) return null;
    return apiRequest<User>('/auth/me');
  },

  // POST /auth/logout
  async logout(): Promise<void> {
    if (API_CONFIG.USE_LIVE_API) {
      await apiRequest<void>('/auth/logout', { method: 'POST' }).catch(() => undefined);
    }
    localStorage.removeItem(JWT_STORAGE_KEY);
  },

  // GET /requests
  async fetchRequests(): Promise<PurchaseRequest[] | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<PurchaseRequest[]>('/requests');
  },

  // POST /requests
  async createRequest(payload: CreateRequestPayload): Promise<PurchaseRequest | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<PurchaseRequest>('/requests', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  // POST /requests/chat-parse
  async parseRequestChat(
    messages: RequestChatMessage[],
    lang?: 'en' | 'ar'
  ): Promise<RequestChatParseResponse> {
    return apiRequest<RequestChatParseResponse>('/requests/chat-parse', {
      method: 'POST',
      lang,
      body: JSON.stringify({ messages, lang })
    });
  },

  // DELETE /requests/:id (Draft deletion)
  async deleteRequest(requestId: string): Promise<void> {
    if (!API_CONFIG.USE_LIVE_API) return;
    await apiRequest<void>(`/requests/${requestId}`, { method: 'DELETE' });
  },

  // PATCH /requests/:id/status
  async updateRequestStatus(
    requestId: string,
    status: RequestStatus,
    reason = ''
  ): Promise<PurchaseRequest | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<PurchaseRequest>(`/requests/${requestId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason })
    });
  },

  // GET /suppliers
  async fetchSuppliers(): Promise<Supplier[]> {
    if (!API_CONFIG.USE_LIVE_API) return REGISTERED_SUPPLIERS;
    return apiRequest<Supplier[]>('/suppliers');
  },

  // POST /requests/:id/invite
  async inviteSuppliers(requestId: string, supplierIds: string[]): Promise<PurchaseRequest | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<PurchaseRequest>(`/requests/${requestId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ supplierIds })
    });
  },

  // GET /quotations (optionally filtered by requestId)
  async fetchQuotations(requestId?: string): Promise<SupplierOffer[] | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    const query = requestId ? `?requestId=${encodeURIComponent(requestId)}` : '';
    return apiRequest<SupplierOffer[]>(`/quotations${query}`);
  },

  // POST /quotations/upload (Multipart FormData for real PDF upload & AI extraction)
  async uploadQuotationPdf(
    requestId: string,
    supplierId: string,
    file: File
  ): Promise<SupplierOffer | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    const formData = new FormData();
    formData.append('requestId', requestId);
    formData.append('supplierId', supplierId);
    formData.append('file', file);
    return apiRequest<SupplierOffer>('/quotations/upload', {
      method: 'POST',
      body: formData
    });
  },

  // POST /quotations/:id/retry-extraction
  async retryAiExtraction(offerId: string): Promise<SupplierOffer | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<SupplierOffer>(`/quotations/${offerId}/retry-extraction`, {
      method: 'POST'
    });
  },

  // PUT /quotations/:id/verify (Save & Approve AI Extraction)
  async verifyAiExtraction(
    offerId: string,
    verifiedFields: VerifyOfferPayload
  ): Promise<SupplierOffer | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<SupplierOffer>(`/quotations/${offerId}/verify`, {
      method: 'PUT',
      body: JSON.stringify(verifiedFields)
    });
  },

  // GET /audit-logs
  async fetchAuditLogs(): Promise<AuditLogEntry[] | null> {
    if (!API_CONFIG.USE_LIVE_API) return null;
    return apiRequest<AuditLogEntry[]>('/audit-logs');
  }
};
