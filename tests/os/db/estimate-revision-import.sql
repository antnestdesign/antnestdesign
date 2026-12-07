\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  admin_id uuid:=gen_random_uuid(); staff_id uuid:=gen_random_uuid(); manager_id uuid:=gen_random_uuid();
  site uuid:=gen_random_uuid(); other_site uuid:=gen_random_uuid(); target uuid; source uuid; other_estimate uuid;
  basis uuid; v2 uuid; request_id uuid:=gen_random_uuid(); pkg uuid; source_revision bigint; target_revision bigint;
  payload jsonb; result jsonb; source_before jsonb; basis_before jsonb; project_before jsonb; package_before jsonb; documents_before jsonb;
  invalid_source uuid; docs jsonb; doc_bytes bytea:=convert_to('%PDF-1.4 synthetic test bytes'||repeat('0',1024),'utf8');
  item_id uuid:=gen_random_uuid(); item_version uuid:=gen_random_uuid(); item_line uuid:=gen_random_uuid();
  frozen jsonb:='{"engine":"estimate-item-v1"}'::jsonb;
  manual_source uuid; unmatched_phone uuid; v3 uuid; v3_before jsonb; manual_before jsonb; new_rev public.estimates;
BEGIN
  IF current_database()<>'and_os_revision_import_pg17' THEN RAISE EXCEPTION 'Dedicated local test database required'; END IF;
  IF has_function_privilege('authenticated','public.and_os_import_estimate_revision(uuid,uuid,uuid,bigint,bigint,uuid,uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.and_os_import_estimate_revision(uuid,uuid,uuid,bigint,bigint,uuid,uuid,boolean)','EXECUTE')
    OR has_function_privilege('anon','public.and_os_estimate_revision_review_sources(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Revision imports are exposed outside of the service role';
  END IF;
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  INSERT INTO auth.users(id) VALUES(admin_id),(staff_id),(manager_id);
  INSERT INTO public.profiles(id,name,role,is_active,must_change_password)
    VALUES(admin_id,'Synthetic admin','admin',true,false),(staff_id,'Synthetic staff','staff',true,false),
      (manager_id,'Synthetic manager','manager',true,false)
    ON CONFLICT (id) DO UPDATE SET name=excluded.name,role=excluded.role,is_active=true,must_change_password=false;
  PERFORM set_config('request.and_os_5b','on',true);
  INSERT INTO public.projects(id,project_name,status,address,os_managed_at,os_managed_by)
    VALUES(site,'Synthetic site','견적','Test apartment 101',now(),admin_id),
      (other_site,'Other synthetic site','견적','Test apartment 102',now(),admin_id);
  PERFORM set_config('request.and_os_5b','',true);

  payload:=jsonb_build_object('project_name','Synthetic site','client_name','Synthetic client','phone','010-0000-0000',
    'address','','area_pyeong',34,'status','견적','total_price',1000000,'cost_total',600000,'margin_rate',40,
    'estimate_data','{"inputs":{},"costTotal":600000,"total":1000000,"customerQuote":{"total":1000000,"groups":[{"label":"철거","total":1000000,"items":[{"name":"Original work","amount":1000000}]}]}}'::jsonb);
  target:=(public.and_os_save_estimate(admin_id,NULL,NULL,payload)->>'id')::uuid;
  basis:=(public.and_os_preliminary_command(admin_id,target,'confirm',1,gen_random_uuid(),public.and_os_preliminary_fingerprint(target),site)->>'versionId')::uuid;
  PERFORM public.and_os_project_flow_command(admin_id,site,'transfer',0,gen_random_uuid(),jsonb_build_object('estimateId',target,'versionId',basis),'ON');
  SELECT to_jsonb(v) INTO basis_before FROM public.preliminary_estimate_versions v WHERE id=basis;

  SELECT jsonb_agg(jsonb_build_object('document_type',kind,'content_json',jsonb_build_object('synthetic',true),'content_hash',repeat('c',64),
    'pdf_bytes','\x'||encode(doc_bytes,'hex'),'pdf_sha256',encode(extensions.digest(doc_bytes,'sha256'),'hex')))
    INTO docs FROM unnest(ARRAY['CONTRACT','QUOTE','SPEC']) kind;
  result:=public.and_os_issue_confirmed_contract(admin_id,site,basis,1,gen_random_uuid(),repeat('b',64),jsonb_build_object(
    'estimate_id',target,'contract_no','AND-2026-12-999',
    'contract_info',jsonb_build_object('project_id',site,'preliminary_version_id',basis,'total_amount',1100000,'supply_amount',1000000,'vat_amount',100000,'amount_basis','supply'),
    'estimate_snapshot',jsonb_build_object('total_price',1100000),'parties','{}'::jsonb,'site_manager','{}'::jsonb,
    'document_options_snapshot','{}'::jsonb,'spec_snapshot','[]'::jsonb,'clause_snapshot','[]'::jsonb,
    'payment_schedule','[{"amount":1100000,"ratio":100}]'::jsonb,'template_version','synthetic','rule_version','synthetic','source_hash',repeat('a',64)),docs,'ON');
  pkg:=(result->>'id')::uuid;
  PERFORM public.and_os_project_flow_command(admin_id,site,'contract',2,gen_random_uuid(),jsonb_build_object(
    'date',current_date,'amount',1000000,'amountBasis','supply','packageId',pkg,'signedAcknowledged',true),'ON');
  PERFORM public.and_os_project_flow_command(admin_id,site,'start',3,gen_random_uuid(),jsonb_build_object('date',current_date),'ON');
  SELECT to_jsonb(p) INTO project_before FROM public.projects p WHERE id=site;
  SELECT to_jsonb(p) INTO package_before FROM public.contract_package_snapshots p WHERE id=pkg;
  SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) INTO documents_before FROM public.contract_document_versions d WHERE package_id=pkg;

  payload:=payload||jsonb_build_object('total_price',1300000,'cost_total',800000,'margin_rate',30,
    'estimate_data','{"inputs":{"managementDiscount":"50000"},"costTotal":800000,"total":1300000,"customerQuote":{"total":1300000,"groups":[{"label":"철거","total":1300000,"items":[{"name":"Revised work","amount":1350000},{"name":"할인금액","amount":-50000,"managementDiscount":true}]}]}}'::jsonb);
  PERFORM set_config('and_os.item_builder','on',true);
  INSERT INTO public.estimate_item_templates(id,draft_config,updated_by) VALUES(item_id,'{}',admin_id);
  INSERT INTO public.estimate_item_versions(id,template_id,version,frozen,reason,published_by)
    VALUES(item_version,item_id,1,frozen,'local fixture',admin_id);
  UPDATE public.estimate_item_templates SET current_version=item_version WHERE id=item_id;
  PERFORM set_config('and_os.item_builder','',true);
  payload:=jsonb_set(payload,'{estimate_data,itemBuilder}',jsonb_build_object('schema',1,'actor',admin_id,'selections','[]'::jsonb,'base','{}'::jsonb,
    'publicRows',jsonb_build_array(jsonb_build_object('id',item_line,'quantity',1,'saleUnitPrice',1350000)),
    'privateRows',jsonb_build_array(jsonb_build_object('id',item_line,'versionId',item_version,'version',jsonb_build_object('frozen',frozen)))));
  source:=(public.and_os_save_estimate(admin_id,NULL,NULL,payload)->>'id')::uuid;
  other_estimate:=(public.and_os_save_estimate(admin_id,NULL,NULL,payload)->>'id')::uuid;
  PERFORM public.and_os_preliminary_command(admin_id,other_estimate,'confirm',1,gen_random_uuid(),
    public.and_os_preliminary_fingerprint(other_estimate),other_site);
  invalid_source:=(public.and_os_save_estimate(admin_id,NULL,NULL,payload||'{"address":"Test apartment 102"}'::jsonb)->>'id')::uuid;
  PERFORM public.and_os_archive_list_item(admin_id,'estimate',invalid_source,false,1);
  PERFORM set_config('and_os.item_builder','on',true);
  UPDATE public.estimate_item_templates SET is_active=false WHERE id=item_id;
  PERFORM set_config('and_os.item_builder','',true);
  BEGIN
    PERFORM public.and_os_save_estimate(admin_id,NULL,NULL,payload);
    RAISE EXCEPTION 'Ordinary save accepted a newly selected inactive item';
  EXCEPTION WHEN check_violation THEN NULL; END;
  SELECT to_jsonb(s),revision INTO source_before,source_revision FROM public.estimates s WHERE id=source;
  SELECT revision INTO target_revision FROM public.estimates WHERE id=target;

  result:=public.and_os_estimate_revision_sources(admin_id,site);
  IF (result->>'nextVersion')::int<>2 OR jsonb_array_length(result->'candidates')<>1
    OR result#>>'{candidates,0,id}'<>source::text THEN RAISE EXCEPTION 'Invalid review candidates: %',result; END IF;
  BEGIN
    PERFORM public.and_os_estimate_revision_sources(staff_id,site);
    RAISE EXCEPTION 'Staff could list revision sources';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(manager_id,site,source,source_revision,target_revision,basis,gen_random_uuid());
    RAISE EXCEPTION 'Manager could overwrite another creator estimate';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,other_estimate,2,target_revision,basis,gen_random_uuid());
    RAISE EXCEPTION 'Could import an estimate bound to another site';
  EXCEPTION WHEN check_violation THEN IF SQLERRM<>'revision_import_source_mismatch' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,source,source_revision+1,target_revision,basis,gen_random_uuid());
    RAISE EXCEPTION 'Could import a stale source';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  PERFORM set_config('request.jwt.claim.role','',true);
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,source,source_revision,target_revision,basis,gen_random_uuid());
    RAISE EXCEPTION 'Expected the item snapshot write to fail after starting the revision';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF NOT EXISTS(SELECT FROM public.estimates WHERE id=target AND confirmation_state='confirmed' AND revision=target_revision) THEN
    RAISE EXCEPTION 'A failed import left a partial draft';
  END IF;
  PERFORM set_config('request.jwt.claim.role','service_role',true);

  result:=public.and_os_import_estimate_revision(admin_id,site,source,source_revision,target_revision,basis,request_id);
  IF result->>'versionNo'<>'2' OR result->>'supply'<>'1300000' OR result->>'estimateId'<>target::text THEN
    RAISE EXCEPTION 'Wrong imported draft: %',result;
  END IF;
  IF public.and_os_import_estimate_revision(admin_id,site,source,source_revision,target_revision,basis,request_id) IS DISTINCT FROM result THEN
    RAISE EXCEPTION 'Retry did not return the same result';
  END IF;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,source,source_revision,(result->>'revision')::bigint,basis,gen_random_uuid());
    RAISE EXCEPTION 'Existing draft could be overwritten';
  EXCEPTION WHEN check_violation THEN IF SQLERRM<>'preliminary_revision_exists' THEN RAISE; END IF; END;
  IF NOT EXISTS(SELECT FROM public.estimates WHERE id=target AND confirmation_state='revising' AND draft_version=2
    AND latest_confirmation_id=basis AND project_name='Synthetic site' AND estimate_data#>>'{inputs,managementDiscount}'='50000'
    AND estimate_data#>>'{customerQuote,groups,0,items,0,name}'='Revised work') THEN RAISE EXCEPTION 'Draft identity or stored pricing differs'; END IF;
  IF NOT EXISTS(SELECT FROM public.estimate_item_estimate_uses WHERE estimate_id=target AND line_id=item_line AND version_id=item_version)
    THEN RAISE EXCEPTION 'Frozen source item reference was not carried forward'; END IF;

  v2:=(public.and_os_preliminary_command(admin_id,target,'confirm',(result->>'revision')::bigint,gen_random_uuid(),
    public.and_os_preliminary_fingerprint(target),site)->>'versionId')::uuid;
  IF NOT EXISTS(SELECT FROM public.preliminary_estimate_versions WHERE id=v2 AND version_no=2 AND estimate_id=target AND supply_amount=1300000) THEN
    RAISE EXCEPTION 'Could not confirm imported V2';
  END IF;
  BEGIN
    PERFORM public.and_os_project_flow_command(admin_id,site,'basis',4,gen_random_uuid(),jsonb_build_object('versionId',v2,'reason','test'),'ON');
    RAISE EXCEPTION 'Signed contract accepted a different basis';
  EXCEPTION WHEN check_violation THEN IF SQLERRM<>'project_flow_basis_locked' THEN RAISE; END IF; END;
  IF (SELECT to_jsonb(s) FROM public.estimates s WHERE id=source) IS DISTINCT FROM source_before
    OR (SELECT to_jsonb(v) FROM public.preliminary_estimate_versions v WHERE id=basis) IS DISTINCT FROM basis_before
    OR (SELECT to_jsonb(p) FROM public.projects p WHERE id=site) IS DISTINCT FROM project_before
    OR (SELECT to_jsonb(p) FROM public.contract_package_snapshots p WHERE id=pkg) IS DISTINCT FROM package_before
    OR (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM public.contract_document_versions d WHERE package_id=pkg)
       IS DISTINCT FROM documents_before THEN RAISE EXCEPTION 'Source, V1, signed amount or issued PDFs changed'; END IF;
  IF (SELECT count(*) FROM public.os_audit_logs WHERE action='ESTIMATE_FLOW_REVISION_IMPORTED' AND target_id=target::text)<>1 THEN
    RAISE EXCEPTION 'Missing or duplicate import audit entry';
  END IF;

  SELECT revision INTO target_revision FROM public.estimates WHERE id=target;
  result:=public.and_os_preliminary_command(admin_id,target,'revise',target_revision,gen_random_uuid(),NULL,site);
  v3:=(public.and_os_preliminary_command(admin_id,target,'confirm',(result->>'revision')::bigint,gen_random_uuid(),
    public.and_os_preliminary_fingerprint(target),site)->>'versionId')::uuid;
  SELECT to_jsonb(v) INTO v3_before FROM public.preliminary_estimate_versions v WHERE id=v3;
  SELECT revision INTO target_revision FROM public.estimates WHERE id=target;
  payload:=payload||jsonb_build_object('project_name','Synthetic site contract revision A',
    'estimate_data',(payload->'estimate_data')-'itemBuilder','phone','01000000000');
  manual_source:=(public.and_os_save_estimate(admin_id,NULL,NULL,payload)->>'id')::uuid;
  unmatched_phone:=(public.and_os_save_estimate(admin_id,NULL,NULL,payload||'{"phone":"01000000001"}'::jsonb)->>'id')::uuid;
  SELECT to_jsonb(s) INTO manual_before FROM public.estimates s WHERE id=manual_source;
  result:=public.and_os_estimate_revision_review_sources(admin_id,site);
  IF (result->>'nextVersion')::int<>4 OR result->>'targetProjectName'<>'Synthetic site'
    OR NOT EXISTS(SELECT FROM jsonb_array_elements(result->'candidates') c
      WHERE c->>'id'=manual_source::text AND c->'siteReviewRequired'='true'::jsonb)
    OR EXISTS(SELECT FROM jsonb_array_elements(result->'candidates') c
      WHERE c->>'id' IN (unmatched_phone::text,other_estimate::text,invalid_source::text)) THEN
    RAISE EXCEPTION 'Wrong candidates for manual site review: %',result;
  END IF;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,manual_source,1,target_revision,basis,gen_random_uuid());
    RAISE EXCEPTION 'Legacy RPC bypassed site review';
  EXCEPTION WHEN check_violation THEN IF SQLERRM<>'revision_import_site_confirmation_required' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(manager_id,site,manual_source,1,target_revision,basis,gen_random_uuid(),true);
    RAISE EXCEPTION 'Manager bypassed site review';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,unmatched_phone,1,target_revision,basis,gen_random_uuid(),true);
    RAISE EXCEPTION 'Acknowledgement bypassed identity check';
  EXCEPTION WHEN check_violation THEN IF SQLERRM<>'revision_import_source_mismatch' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.and_os_import_estimate_revision(admin_id,site,other_estimate,2,target_revision,basis,gen_random_uuid(),true);
    RAISE EXCEPTION 'Acknowledgement bypassed project scope';
  EXCEPTION WHEN check_violation THEN IF SQLERRM<>'revision_import_source_mismatch' THEN RAISE; END IF; END;
  result:=public.and_os_import_estimate_revision(admin_id,site,manual_source,1,target_revision,basis,gen_random_uuid(),true);
  SELECT * INTO STRICT new_rev FROM public.estimates WHERE id=target;
  IF public.and_os_revision_source_requires_site_review(
    jsonb_populate_record(NULL::public.estimates,manual_before||'{"address":"Unit 102"}'::jsonb),
    jsonb_populate_record(new_rev,'{"address":"Unit 101"}'::jsonb)) THEN
    RAISE EXCEPTION 'Different known addresses were eligible for manual site review';
  END IF;
  IF new_rev.confirmation_state<>'revising' OR new_rev.draft_version<>4 OR new_rev.latest_confirmation_id<>v3
    OR new_rev.project_name<>'Synthetic site' OR new_rev.total_price<>1300000 THEN
    RAISE EXCEPTION 'Wrong imported V4 draft: %',result;
  END IF;
  IF NOT EXISTS(SELECT FROM public.os_audit_logs WHERE action='ESTIMATE_FLOW_REVISION_IMPORTED' AND target_id=target::text
    AND after_data->>'source_id'=manual_source::text AND after_data->'site_match_admin_confirmed'='true'::jsonb) THEN
    RAISE EXCEPTION 'Administrator site confirmation was not audited';
  END IF;
  IF (SELECT to_jsonb(s) FROM public.estimates s WHERE id=manual_source) IS DISTINCT FROM manual_before
    OR (SELECT to_jsonb(v) FROM public.preliminary_estimate_versions v WHERE id=v3) IS DISTINCT FROM v3_before
    OR (SELECT to_jsonb(p) FROM public.projects p WHERE id=site) IS DISTINCT FROM project_before
    OR (SELECT to_jsonb(p) FROM public.contract_package_snapshots p WHERE id=pkg) IS DISTINCT FROM package_before THEN
    RAISE EXCEPTION 'Manual import changed original records';
  END IF;
END $$;

ROLLBACK;
