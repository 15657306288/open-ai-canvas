import { Button, Skeleton } from "antd";
import { CircleAlert, Crown, FolderOpen, HardDrive } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { MembershipSchedule } from "@/components/payment/membership";
import type { MembershipStatus } from "@/services/api/membership";
import { PaymentBrandIcon } from "@/components/payment-brand-icons";
import { CreditStar } from "@/components/ui/credit-star";
import { formatCredits } from "@/constant/credits";
import { currentLocale, translate } from "@/i18n";
import { accountStorageMeter, accountStorageStateMessage, formatStorageCapacity, formatStorageDate, formatStorageDuration } from "@/lib/account-storage-usage";
import { estimatePaymentCharge, purchaseOptionForBrand, type PaymentOption } from "@/lib/payment-options";
import { cn } from "@/lib/utils";
import { formatPaymentAmount, type TopupProduct, type TopupProductKind } from "@/services/api/payments";
import type { AccountFileStorageUsage } from "@/services/api/resources";
import { storageGrantActive, type UserStorageGrant } from "@/services/api/storage-grants";
import "./workspace-wallet-topup.css";

export type TopupCategory = "all" | TopupProductKind;
const SALE_TIME_FORMAT: Intl.DateTimeFormatOptions = { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" };

function productAvailability(product: TopupProduct) {
    if (product.saleStatus === "upcoming") return translate("account.wallet.topup.startsAt", { time: product.saleStartAt ? new Date(product.saleStartAt).toLocaleString(currentLocale(), SALE_TIME_FORMAT) : translate("account.wallet.topup.tbd") });
    if (product.saleStatus === "ended") return translate("account.wallet.topup.ended");
    if (product.saleStatus === "sold_out") return translate("account.wallet.topup.soldOut");
    if (product.saleStrategy === "inventory") return translate("account.wallet.topup.stockRemaining", { count: product.stockRemaining ?? 0 });
    if (product.saleStrategy === "periodic") return translate("account.wallet.topup.periodicLimit", { days: product.periodDays, limit: product.periodPurchaseLimit });
    if (product.saleStrategy === "timed" && product.saleEndAt) return translate("account.wallet.topup.endsAt", { time: new Date(product.saleEndAt).toLocaleString(currentLocale(), SALE_TIME_FORMAT) });
    return "";
}
export function topupProductValue(product: TopupProduct) {
    if (product.kind === "membership") return [translate("membership.duration", { days: product.membershipDays }), translate("membership.access", { group: product.membershipGroup })].join(" · ");
    return product.kind === "storage" ? `+${formatStorageCapacity(product.storageBytes)}` : translate("account.wallet.topup.creditsValue", { amount: formatCredits(product.creditsMicrocredits, 6) });
}
function ProductCard({
    product,
    options,
    rate,
    creating,
    membership,
    membershipError,
    onPay,
}: {
    product: TopupProduct;
    options: PaymentOption[];
    rate?: string;
    creating: boolean;
    membership?: MembershipStatus;
    membershipError?: string;
    onPay: (product: TopupProduct, option: PaymentOption) => void;
}) {
    const { t } = useTranslation();
    const Icon = product.kind === "storage" ? HardDrive : product.kind === "membership" ? Crown : CreditStar;
    const availability = productAvailability(product);
    const isMembership = product.kind === "membership";
    const membershipUnavailable = isMembership && (!membership?.salesEnabled || Boolean(membershipError));
    return (
        <article data-plan={isMembership ? product.id : undefined} className={cn("wallet-topup-card", `is-${product.kind}`, !product.canPurchase && "is-unavailable")}>
            <div className="wallet-topup-card-head">
                <span className="wallet-topup-kind-icon">
                    <Icon aria-hidden />
                </span>
                <h4 className="wallet-topup-card-name">{product.name}</h4>
            </div>
            <div className="wallet-topup-card-value">{topupProductValue(product)}</div>
            {isMembership ? (
                product.creditsMicrocredits > 0 && <p className="wallet-topup-card-description">{t("membership.cardBonus", { credits: formatCredits(product.creditsMicrocredits, 6) })}</p>
            ) : (
                <p className="wallet-topup-card-description">{product.description || (product.kind === "storage" ? "给素材与作品，留更多空间" : "从一个想法，到下一部作品")}</p>
            )}
            <div className="wallet-topup-card-meta">
                {product.kind === "storage" ? <span className="wallet-topup-chip">{formatStorageDuration(product.storageDurationDays)}</span> : null}
                {availability ? <span className="wallet-topup-chip">{availability}</span> : null}
            </div>
            {isMembership && membership ? <MembershipSchedule state={membership} selected={product} showPeriods={false} /> : null}
            <div className="wallet-topup-card-price">{formatPaymentAmount(product.amountFen, product.currency)}</div>
            <div className="wallet-topup-purchase-actions">
                {(["alipay", "wechat"] as const).map((brand) => {
                    const option = purchaseOptionForBrand(options, brand, (candidate) => Boolean(estimatePaymentCharge(product.amountFen, product.currency, candidate.settlementCurrency, rate)));
                    const charge = option ? estimatePaymentCharge(product.amountFen, product.currency, option.settlementCurrency, rate) : null;
                    const label = brand === "alipay" ? "支付宝购买" : "微信购买";
                    return (
                        <Button
                            key={brand}
                            className={`wallet-purchase is-${brand}`}
                            disabled={creating || membershipUnavailable || !product.canPurchase || !option}
                            title={!option ? `${brand === "alipay" ? "支付宝" : "微信"}支付暂不可用` : undefined}
                            icon={<PaymentBrandIcon providerId={option?.providerId || ""} icon={brand === "alipay" ? "brand:alipay" : "brand:wechat-pay"} compact />}
                            onClick={() => {
                                if (option) onPay(product, option);
                            }}
                        >
                            <span>
                                {creating ? "正在创建订单…" : label}
                                {charge && charge.currency !== product.currency ? <small>{t("account.wallet.topup.convertedAmount", { amount: formatPaymentAmount(charge.amountFen, charge.currency) })}</small> : null}
                            </span>
                        </Button>
                    );
                })}
            </div>
        </article>
    );
}
function StorageSummary({ usage, grants, onCleanAssets }: { usage?: AccountFileStorageUsage; grants: UserStorageGrant[]; onCleanAssets: () => void }) {
    const { t } = useTranslation();
    const meter = accountStorageMeter(usage);
    const stateMessage = accountStorageStateMessage(meter);
    const activeGrants = grants.filter(storageGrantActive);
    return (
        <div className="wallet-topup-storage">
            <div className="wallet-topup-storage-usage">
                <span>
                    已用 <b>{usage ? meter.usedLabel : "--"}</b> / {usage ? meter.totalLabel : "--"}
                </span>
                <span
                    className={cn("wallet-topup-storage-track", meter.tone !== "ok" && `is-${meter.tone}`)}
                    role="progressbar"
                    aria-label={t("account.layout.storage.progress")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(meter.percent)}
                >
                    <span style={{ width: `${meter.percent}%` }} />
                </span>
                <span>{meter.purchasedLabel ? t("account.wallet.topup.basePurchased", { base: meter.baseLabel, purchased: meter.purchasedLabel }) : t("account.wallet.topup.base", { size: meter.baseLabel })}</span>
            </div>
            {stateMessage ? (
                <div className={cn("wallet-topup-storage-alert", meter.state === "read_only" && "is-read-only")} role="status">
                    <CircleAlert />
                    <span>{stateMessage}</span>
                    <Button icon={<FolderOpen />} onClick={onCleanAssets}>
                        {t("account.layout.storageNotice.cleanUp")}
                    </Button>
                </div>
            ) : null}
            {activeGrants.length ? (
                <ul className="wallet-topup-grants">
                    {activeGrants.map((grant) => (
                        <li key={grant.id}>
                            +{formatStorageCapacity(grant.bytes)} · {grant.expiresAt ? t("account.wallet.topup.expiresAt", { date: formatStorageDate(grant.expiresAt) }) : t("account.wallet.topup.permanent")}
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}
export function WalletTopupPanel({
    loading,
    products,
    paymentOptions,
    usdCnyRate,
    focusKind,
    focusToken,
    creating,
    onPay,
    membership,
    membershipError,
    storageUsage,
    storageGrants,
    onCleanAssets,
}: {
    loading: boolean;
    products: TopupProduct[];
    paymentOptions: PaymentOption[];
    usdCnyRate?: string;
    focusKind?: TopupProductKind;
    focusToken?: number;
    creating: boolean;
    onPay: (product: TopupProduct, option: PaymentOption) => void;
    membership?: MembershipStatus;
    membershipError?: string;
    storageUsage?: AccountFileStorageUsage;
    storageGrants: UserStorageGrant[];
    onCleanAssets: () => void;
}) {
    const groupsRef = useRef<HTMLDivElement>(null);
    const { t } = useTranslation();
    useEffect(() => {
        if (loading || !focusKind) return;
        const container = groupsRef.current;
        const target = container?.querySelector<HTMLElement>(`[data-topup-kind="${focusKind}"]`);
        if (!container || !target) return;
        container.scrollTo({ top: target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }, [loading, focusKind, focusToken]);
    return (
        <div className="workspace-wallet-content wallet-topup">
            <div ref={groupsRef} className="wallet-topup-groups">
                <div className="wallet-market-intro">
                    <span>MEIYEAI · 创作补给</span>
                    <h2>为下一次灵感，准备就绪</h2>
                    <p>补充积分，拓展空间，让创作继续。</p>
                </div>
                {loading ? (
                    <Skeleton active paragraph={{ rows: 8 }} />
                ) : (
                    (["membership", "credits", "storage"] as const)
                        .filter((kind) => kind === "storage" || products.some((p) => p.kind === kind) || (kind === "membership" && Boolean(membership?.periods.length || membershipError)))
                        .map((kind) => {
                            const items = products.filter((product) => product.kind === kind);
                            if (kind === "membership") items.sort((a, b) => (a.membershipDays ?? a.sortOrder) - (b.membershipDays ?? b.sortOrder));
                            const Icon = kind === "storage" ? HardDrive : kind === "membership" ? Crown : CreditStar;
                            return (
                                <section key={kind} className={cn("wallet-topup-group", `is-${kind}`)} data-topup-kind={kind} aria-labelledby={`wallet-topup-group-${kind}`}>
                                    <header className="wallet-topup-group-head">
                                        <Icon aria-hidden />
                                        <div>
                                            <h3 id={`wallet-topup-group-${kind}`}>{kind === "membership" ? t("membership.group") : t(`account.wallet.topup.kinds.${kind}.group`)}</h3>
                                            {kind === "membership" ? <p>{t("membership.description")}</p> : <p>{t(`account.wallet.topup.kinds.${kind}.description`)}</p>}
                                        </div>
                                    </header>
                                    {kind === "storage" ? <StorageSummary usage={storageUsage} grants={storageGrants} onCleanAssets={onCleanAssets} /> : null}
                                    {kind === "membership" && (membershipError ? <p role="alert">{membershipError}</p> : membership && <MembershipSchedule state={membership} />)}
                                    {items.length ? (
                                        <div className="wallet-topup-grid">
                                            {items.map((product) => (
                                                <ProductCard key={product.id} product={product} options={paymentOptions} rate={usdCnyRate} creating={creating} membership={membership} membershipError={membershipError} onPay={onPay} />
                                            ))}
                                        </div>
                                    ) : kind !== "membership" ? (
                                        <div className="wallet-topup-group-empty">{t(`account.wallet.topup.kinds.${kind}.empty`)}</div>
                                    ) : null}
                                </section>
                            );
                        })
                )}
            </div>
        </div>
    );
}
