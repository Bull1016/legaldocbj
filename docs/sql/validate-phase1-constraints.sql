-- À lancer après les migrations 0002 et 0003, une fois les anomalies corrigées.
-- 1. Repérer les lignes qui violent les nouvelles règles :
SELECT 'user.role' AS regle, count(*) FROM "user" WHERE role NOT IN ('admin', 'agent', 'client')
UNION ALL SELECT 'request.status', count(*) FROM request WHERE status NOT IN ('draft', 'submitted', 'in_review', 'need_info', 'completed', 'rejected')
UNION ALL SELECT 'request.paymentStatus', count(*) FROM request WHERE "paymentStatus" NOT IN ('unpaid', 'pending', 'paid')
UNION ALL SELECT 'payment.status', count(*) FROM payment WHERE status NOT IN ('pending', 'approved', 'declined', 'canceled')
UNION ALL SELECT 'subscription.status', count(*) FROM subscription WHERE status NOT IN ('pending', 'active', 'canceled', 'expired')
UNION ALL SELECT 'document_field.fieldType', count(*) FROM document_field WHERE "fieldType" NOT IN ('text', 'textarea', 'date', 'number', 'select', 'file')
UNION ALL SELECT 'request sans utilisateur', count(*) FROM request r WHERE NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = r."userId")
UNION ALL SELECT 'request sans démarche', count(*) FROM request r WHERE NOT EXISTS (SELECT 1 FROM document_type d WHERE d.id = r."documentTypeId")
UNION ALL SELECT 'request_value orphelines', count(*) FROM request_value v WHERE NOT EXISTS (SELECT 1 FROM request r WHERE r.id = v."requestId")
UNION ALL SELECT 'request_event orphelins', count(*) FROM request_event e WHERE NOT EXISTS (SELECT 1 FROM request r WHERE r.id = e."requestId")
UNION ALL SELECT 'document_field orphelins', count(*) FROM document_field f WHERE NOT EXISTS (SELECT 1 FROM document_type d WHERE d.id = f."documentTypeId")
UNION ALL SELECT 'payment sans utilisateur', count(*) FROM payment p WHERE NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = p."userId")
UNION ALL SELECT 'legal_advice.status', count(*) FROM legal_advice WHERE status NOT IN ('pending', 'assigned', 'answered', 'closed')
UNION ALL SELECT 'legal_template.price', count(*) FROM legal_template WHERE price < 0
UNION ALL SELECT 'company sans utilisateur', count(*) FROM company c WHERE NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = c."userId");

-- 2. Quand tout est à 0 :
ALTER TABLE "company" VALIDATE CONSTRAINT "company_userId_user_id_fk";
ALTER TABLE "document_field" VALIDATE CONSTRAINT "document_field_documentTypeId_document_type_id_fk";
ALTER TABLE "legal_advice" VALIDATE CONSTRAINT "legal_advice_userId_user_id_fk";
ALTER TABLE "legal_advice" VALIDATE CONSTRAINT "legal_advice_assignedAgentId_user_id_fk";
ALTER TABLE "payment" VALIDATE CONSTRAINT "payment_userId_user_id_fk";
ALTER TABLE "payment" VALIDATE CONSTRAINT "payment_subscriptionId_subscription_id_fk";
ALTER TABLE "request" VALIDATE CONSTRAINT "request_userId_user_id_fk";
ALTER TABLE "request" VALIDATE CONSTRAINT "request_documentTypeId_document_type_id_fk";
ALTER TABLE "request" VALIDATE CONSTRAINT "request_companyId_company_id_fk";
ALTER TABLE "request" VALIDATE CONSTRAINT "request_assignedTo_user_id_fk";
ALTER TABLE "request_event" VALIDATE CONSTRAINT "request_event_requestId_request_id_fk";
ALTER TABLE "request_value" VALIDATE CONSTRAINT "request_value_requestId_request_id_fk";
ALTER TABLE "subscription" VALIDATE CONSTRAINT "subscription_userId_user_id_fk";
ALTER TABLE "document_field" VALIDATE CONSTRAINT "document_field_type_check";
ALTER TABLE "document_type" VALIDATE CONSTRAINT "document_type_price_check";
ALTER TABLE "payment" VALIDATE CONSTRAINT "payment_status_check";
ALTER TABLE "payment" VALIDATE CONSTRAINT "payment_amount_check";
ALTER TABLE "request" VALIDATE CONSTRAINT "request_status_check";
ALTER TABLE "request" VALIDATE CONSTRAINT "request_payment_status_check";
ALTER TABLE "subscription" VALIDATE CONSTRAINT "subscription_status_check";
ALTER TABLE "subscription" VALIDATE CONSTRAINT "subscription_price_check";
ALTER TABLE "user" VALIDATE CONSTRAINT "user_role_check";
ALTER TABLE "legal_advice" VALIDATE CONSTRAINT "legal_advice_status_check";
ALTER TABLE "legal_template" VALIDATE CONSTRAINT "legal_template_price_check";
