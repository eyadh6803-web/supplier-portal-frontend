import React, { useMemo, useState } from 'react';
import { Bot, RefreshCw, Send, ShieldCheck, User as UserIcon } from 'lucide-react';
import { TRANSLATIONS } from '../../i18n/translations';
import {
  ProcuraApiService,
  RequestChatDraft,
  RequestChatMessage
} from '../../services/procuraApi';
import {
  Language,
  PurchaseRequest,
  ScreenId,
  ThemeMode,
  User
} from '../../types/procurement';
import { getThemeClasses } from '../../utils/themeClasses';

interface CreateRequestScreenProps {
  theme: ThemeMode;
  lang: Language;
  currentUser: User;
  onCreated: (newRequest: PurchaseRequest) => void;
  onAddAudit: (
    action: string,
    actionAr: string,
    requestId: string,
    details: string,
    detailsAr: string
  ) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onNavigate: (screen: ScreenId) => void;
}

const CRITICAL_KEYS: Array<keyof RequestChatDraft> = [
  'title',
  'technicalSpecifications',
  'quantity',
  'estimatedBudgetUsd',
  'targetDeliveryDate'
];

export const CreateRequestScreen: React.FC<CreateRequestScreenProps> = ({
  theme,
  lang,
  currentUser,
  onCreated,
  onAddAudit,
  onToast,
  onNavigate
}) => {
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ar';
  const { isDark, bgSurface, bgSubtle, textMuted, divider } = getThemeClasses(theme);

  const [messages, setMessages] = useState<RequestChatMessage[]>(() => [
    {
      role: 'assistant',
      content: isRtl
        ? 'أنا موظف AI مساعد في PROCURA. اكتب لي تفاصيل الطلب اللي محتاجه، وهسألك عن أي بيانات ناقصة قبل الإرسال.'
        : 'I am an AI assistant employee at PROCURA. Tell me what you need to purchase, and I will ask for any missing details before submitting.'
    }
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [readyToSubmit, setReadyToSubmit] = useState(false);
  const [missingFields, setMissingFields] = useState<string[]>(CRITICAL_KEYS);
  const [draft, setDraft] = useState<RequestChatDraft>({});

  const missingCritical = useMemo(() => {
    const list: string[] = [];
    if (!draft.title?.trim()) list.push(isRtl ? 'عنوان الطلب' : 'Request Title');
    if (!draft.technicalSpecifications?.trim()) {
      list.push(isRtl ? 'المواصفات الفنية' : 'Technical Specifications');
    }
    if (!draft.quantity || Number(draft.quantity) <= 0) {
      list.push(isRtl ? 'الكمية' : 'Quantity');
    }
    if (!draft.estimatedBudgetUsd || Number(draft.estimatedBudgetUsd) <= 0) {
      list.push(isRtl ? 'الميزانية التقديرية (USD)' : 'Estimated Budget (USD)');
    }
    if (!draft.targetDeliveryDate?.trim()) {
      list.push(isRtl ? 'تاريخ التسليم المطلوب' : 'Target Delivery Date');
    }
    return list;
  }, [draft, isRtl]);

  const canSubmit = readyToSubmit && missingCritical.length === 0;

  const handleSendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || thinking) return;

    const nextMessages: RequestChatMessage[] = [
      ...messages,
      { role: 'user', content: trimmed }
    ];
    setMessages(nextMessages);
    setInput('');
    setThinking(true);

    try {
      const res = await ProcuraApiService.parseRequestChat(nextMessages, lang);
      const mergedDraft: RequestChatDraft = {
        ...draft,
        ...(res.draft || {})
      };
      setDraft(mergedDraft);
      setReadyToSubmit(Boolean(res.ready_to_submit));
      setMissingFields(Array.isArray(res.missing_fields) ? res.missing_fields : []);

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply }
      ]);
    } catch (err) {
      const fallbackMsg =
        err instanceof Error
          ? err.message
          : isRtl
          ? 'حصل خطأ أثناء تحليل الرسالة.'
          : 'Failed to analyze chat message.';
      setMessages((prev) => [...prev, { role: 'assistant', content: fallbackMsg }]);
      onToast(fallbackMsg, 'error');
    } finally {
      setThinking(false);
    }
  };

  const handleCreate = async (targetStatus: 'Draft' | 'Submitted') => {
    if (submitting) return;
    if (targetStatus === 'Submitted' && !canSubmit) {
      onToast(
        isRtl
          ? `أكمل البيانات الناقصة الأول: ${missingCritical.join('، ')}`
          : `Please complete missing required details: ${missingCritical.join(', ')}`,
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      const title = (draft.title || '').trim() || (isRtl ? 'طلب شراء' : 'Purchase Request');
      const description =
        (draft.technicalSpecifications || '').trim() ||
        (isRtl ? 'مواصفات شراء مؤسسية قياسية.' : 'Standard enterprise procurement specification.');
      const quantity = Number(draft.quantity || 1);
      const estimatedBudget = Number(draft.estimatedBudgetUsd || 0);
      const reason = (draft.businessJustification || '').trim();
      const deliveryDate = (draft.targetDeliveryDate || '').trim() || '30/12/2026';

      const apiCreated = await ProcuraApiService.createRequest({
        title,
        titleAr: title,
        description,
        descriptionAr: description,
        quantity,
        estimatedBudget,
        reason,
        reasonAr: reason,
        deliveryDate,
        status: targetStatus
      });

      const newReq: PurchaseRequest = apiCreated || {
        id: `PR-${Math.floor(1051 + Math.random() * 899)}`,
        title,
        titleAr: title,
        description,
        descriptionAr: description,
        quantity,
        estimatedBudget,
        reason,
        reasonAr: reason,
        deliveryDate,
        requesterId: currentUser.id,
        requesterName: currentUser.name,
        requesterNameAr: currentUser.nameAr,
        status: targetStatus,
        createdDate: new Date().toISOString().split('T')[0],
        invitedSupplierIds: []
      };

      onCreated(newReq);
      onAddAudit(
        targetStatus === 'Draft' ? 'Saved Request Draft' : 'Created & Submitted Request',
        targetStatus === 'Draft' ? 'حفظ مسودة طلب' : 'إنشاء وإرسال طلب شراء',
        newReq.id,
        `${newReq.title} (${newReq.quantity} units, $${newReq.estimatedBudget.toLocaleString()})`,
        `${newReq.titleAr} (${newReq.quantity} وحدة، $${newReq.estimatedBudget.toLocaleString()})`
      );
      onNavigate(4);
      onToast(
        targetStatus === 'Draft'
          ? isRtl
            ? 'تم حفظ الطلب كمسودة'
            : 'Purchase request saved as Draft.'
          : isRtl
          ? 'تم إرسال طلب الشراء بنجاح'
          : 'Purchase request submitted to Procurement.'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Failed to create purchase request.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className={`flex items-center justify-between gap-4 pb-5 border-b ${divider}`}>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t.createReqTitle}</h1>
          <p className={`text-sm mt-1 ${textMuted}`}>{t.createReqSub}</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(2)}
          className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${bgSurface} hover:border-[#E32236]/50`}
        >
          {t.cancel}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* AI Chat Requester */}
        <div className={`lg:col-span-8 rounded-xl border overflow-hidden flex flex-col ${bgSurface}`}>
          <div className="p-4 sm:p-5 space-y-3 max-h-[420px] overflow-y-auto">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-2.5 ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-lg bg-[#E32236]/15 text-[#E32236] flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] px-3.5 py-2.5 rounded-xl text-sm whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-[#E32236] text-white'
                      : `${bgSubtle} border ${divider}`
                  }`}
                >
                  {msg.content}
                </div>
                {msg.role === 'user' && (
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${bgSubtle}`}>
                    <UserIcon className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className={`p-4 border-t ${divider} flex items-center gap-2`}>
            <input
              type="text"
              value={input}
              disabled={thinking}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendMessage();
              }}
              placeholder={
                isRtl
                  ? 'اكتب تفاصيل الطلب هنا...'
                  : 'Type your request requirements here...'
              }
              className={`flex-1 px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-[#E32236] ${bgSubtle}`}
            />
            <button
              type="button"
              disabled={thinking || !input.trim()}
              onClick={handleSendMessage}
              className="px-4 py-2.5 rounded-lg bg-[#E32236] hover:bg-[#C81B2D] text-white text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {thinking ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isRtl ? 'إرسال' : 'Send'}</span>
            </button>
          </div>

          <div className={`px-4 py-3.5 border-t ${divider} flex flex-wrap items-center justify-between gap-3`}>
            <div className="text-xs">
              {missingCritical.length > 0 ? (
                <span className="text-[#E32236] font-medium">
                  {isRtl
                    ? `ناقص: ${missingCritical.join('، ')}`
                    : `Missing: ${missingCritical.join(', ')}`}
                </span>
              ) : (
                <span className="text-emerald-500 font-medium">
                  {isRtl
                    ? 'كل البيانات الأساسية مكتملة وجاهز للإرسال'
                    : 'All required details complete — ready to submit'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleCreate('Draft')}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold transition disabled:opacity-60 cursor-pointer ${bgSubtle} hover:border-[#E32236]/50`}
              >
                {t.saveDraft}
              </button>
              <button
                type="button"
                disabled={submitting || !canSubmit}
                onClick={() => handleCreate('Submitted')}
                className="px-5 py-2 rounded-lg bg-[#E32236] hover:bg-[#C81B2D] text-white text-xs font-semibold transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{t.submitRequest}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Formatted Request Preview */}
        <div className={`lg:col-span-4 rounded-xl border overflow-hidden ${bgSurface}`}>
          <div className={`px-6 py-4 border-b ${divider}`}>
            <h2 className="text-sm font-bold">
              {isRtl ? 'ملخص طلب الشراء' : 'Requisition Summary'}
            </h2>
          </div>

          <div className={`divide-y ${isDark ? 'divide-white/[0.06]' : 'divide-slate-900/[0.06]'}`}>
            <div className="p-5">
              <div className={`text-xs font-medium ${textMuted}`}>{t.reqTitle}</div>
              <div className="font-semibold text-sm mt-1">{draft.title || '—'}</div>
            </div>

            <div className="p-5">
              <div className={`text-xs font-medium ${textMuted}`}>
                {isRtl ? 'المواصفات الفنية' : 'Technical Specifications'}
              </div>
              <div className="text-xs mt-1 whitespace-pre-line">
                {draft.technicalSpecifications || '—'}
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x dark:divide-white/[0.06] divide-slate-900/[0.06]">
              <div className="p-5">
                <div className={`text-xs font-medium ${textMuted}`}>{t.quantity}</div>
                <div className="font-mono-code tabular-nums font-bold text-base mt-1">
                  {draft.quantity || '0'} {t.units}
                </div>
              </div>
              <div className="p-5">
                <div className={`text-xs font-medium ${textMuted}`}>{t.estBudget}</div>
                <div className="font-mono-code tabular-nums font-bold text-base text-[#E32236] mt-1">
                  ${Number(draft.estimatedBudgetUsd || 0).toLocaleString()}
                </div>
              </div>
            </div>

            <div className="p-5 space-y-2">
              <div>
                <div className={`text-xs font-medium ${textMuted}`}>
                  {isRtl ? 'تاريخ التسليم' : 'Target Delivery Date'}
                </div>
                <div className="font-semibold text-sm mt-0.5">
                  {draft.targetDeliveryDate || '—'}
                </div>
              </div>
              <div>
                <div className={`text-xs font-medium ${textMuted}`}>
                  {isRtl ? 'المبرر (اختياري)' : 'Business Justification (Optional)'}
                </div>
                <div className="text-xs mt-0.5">
                  {draft.businessJustification || '—'}
                </div>
              </div>
            </div>

            <div className="p-5">
              <div className={`text-xs font-medium ${textMuted}`}>{t.requesterLabel}</div>
              <div className="font-semibold text-sm mt-1">
                {isRtl ? currentUser.nameAr : currentUser.name}
              </div>
            </div>

            <div className={`p-5 text-xs leading-relaxed flex items-start gap-3 ${bgSubtle} ${textMuted}`}>
              <ShieldCheck className="w-4 h-4 text-[#E32236] shrink-0 mt-0.5" />
              <span>
                {isRtl
                  ? 'يتم تسجيل الطلب في سجل التدقيق وإحالته تلقائياً إلى قسم المشتريات فور الإرسال.'
                  : 'Submitting this requisition logs an audit event and routes specifications to Strategic Procurement.'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
