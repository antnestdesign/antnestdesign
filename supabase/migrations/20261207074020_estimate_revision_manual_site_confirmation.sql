BEGIN;

CREATE FUNCTION public.and_os_revision_source_requires_site_review(p_source public.estimates,p_target public.estimates)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE phone_digits text:=regexp_replace(coalesce(p_source.phone,''),'[^0-9]','','g');
BEGIN
  RETURN p_source.id IS NOT NULL AND p_target.id IS NOT NULL AND p_source.id<>p_target.id
    AND coalesce(p_source.total_price,0)>0
    AND nullif(btrim(p_source.project_name),'') IS NOT NULL AND nullif(btrim(p_target.project_name),'') IS NOT NULL
    AND nullif(btrim(p_source.client_name),'') IS NOT NULL
    AND lower(btrim(p_source.client_name)) IS NOT DISTINCT FROM lower(btrim(p_target.client_name))
    AND length(phone_digits)>=7 AND phone_digits=regexp_replace(coalesce(p_target.phone,''),'[^0-9]','','g')
    AND (regexp_replace(coalesce(p_source.address,''),'[[:space:],]+','','g')=''
      OR regexp_replace(coalesce(p_target.address,''),'[[:space:],]+','','g')='')
    AND NOT EXISTS(SELECT FROM public.os_list_archive WHERE kind='estimate' AND target_id=p_source.id)
    AND public.and_os_preliminary_project(p_source.id) IS NULL;
EXCEPTION WHEN check_violation THEN
  IF SQLERRM='preliminary_project_conflict' THEN RETURN false; END IF;
  RAISE;
END $$;

CREATE FUNCTION public.and_os_estimate_revision_review_sources(p_actor uuid,p_project uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; target public.estimates; candidates jsonb;
BEGIN
  result:=public.and_os_estimate_revision_sources(p_actor,p_project);
  IF NOT EXISTS(SELECT FROM public.profiles WHERE id=p_actor AND role='admin' AND is_active AND NOT must_change_password) THEN
    RETURN result;
  END IF;
  SELECT * INTO STRICT target FROM public.estimates WHERE id=(result->>'estimateId')::uuid;
  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e."updatedAt" DESC NULLS LAST,e.id),'[]'::jsonb) INTO candidates
  FROM (
    SELECT s.id,s.project_name AS "projectName",s.total_price AS supply,s.revision::text AS revision,
      coalesce(s.updated_at,s.created_at) AS "updatedAt",true AS "siteReviewRequired"
    FROM public.estimates s
    WHERE lower(btrim(s.client_name))=lower(btrim(target.client_name))
      AND public.and_os_revision_source_requires_site_review(s,target)
      AND NOT public.and_os_revision_source_matches(s,target,p_project)
      AND public.and_os_estimate_can_edit(p_actor,s.id)
      AND public.and_os_preliminary_issues(to_jsonb(s))='[]'::jsonb
    ORDER BY coalesce(s.updated_at,s.created_at) DESC NULLS LAST,s.id LIMIT 50
  ) e;
  RETURN result||jsonb_build_object('targetProjectName',target.project_name,'candidates',(result->'candidates')||candidates);
END $$;

CREATE FUNCTION public.and_os_import_estimate_revision(
  p_actor uuid,p_project uuid,p_source uuid,p_source_revision bigint,p_estimate_revision bigint,p_basis uuid,p_request uuid,p_site_confirmed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.profiles; pr public.projects; src public.estimates; target public.estimates; prior jsonb;
  revision_result jsonb; saved jsonb; payload jsonb; contact_fields jsonb; header_fields jsonb; command jsonb; result jsonb;
  manual_site boolean:=false;
BEGIN
  IF p_source IS NULL OR p_source_revision IS NULL OR p_estimate_revision IS NULL OR p_basis IS NULL OR p_request IS NULL OR p_site_confirmed IS NULL THEN
    RAISE EXCEPTION 'revision_import_invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO a FROM public.profiles WHERE id=p_actor AND role IN ('admin','manager') AND is_active AND NOT must_change_password FOR SHARE;
  IF NOT FOUND OR (p_site_confirmed AND a.role<>'admin') THEN RAISE EXCEPTION 'estimate_access_denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO pr FROM public.projects WHERE id=p_project FOR SHARE;
  IF NOT FOUND OR pr.flow_version_id IS NULL OR EXISTS(SELECT FROM public.os_list_archive WHERE kind='contract' AND target_id=p_project) THEN
    RAISE EXCEPTION 'revision_import_unavailable' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM public.estimates WHERE id IN (p_source,pr.flow_estimate_id) ORDER BY id FOR UPDATE;
  SELECT * INTO target FROM public.estimates WHERE id=pr.flow_estimate_id;
  SELECT * INTO src FROM public.estimates WHERE id=p_source;
  IF NOT public.and_os_estimate_can_edit(p_actor,target.id) OR NOT public.and_os_estimate_can_edit(p_actor,src.id) THEN
    RAISE EXCEPTION 'estimate_access_denied' USING ERRCODE='42501';
  END IF;
  IF src.id=target.id OR EXISTS(SELECT FROM public.os_list_archive WHERE kind='estimate' AND target_id=target.id) THEN
    RAISE EXCEPTION 'revision_import_source_mismatch' USING ERRCODE='23514';
  END IF;
  IF NOT public.and_os_revision_source_matches(src,target,p_project) THEN
    IF NOT public.and_os_revision_source_requires_site_review(src,target) THEN
      RAISE EXCEPTION 'revision_import_source_mismatch' USING ERRCODE='23514';
    END IF;
    IF a.role<>'admin' OR NOT p_site_confirmed THEN
      RAISE EXCEPTION 'revision_import_site_confirmation_required' USING ERRCODE='23514';
    END IF;
    manual_site:=true;
  END IF;
  command:=jsonb_build_array(p_project,target.id,p_source,p_source_revision,p_estimate_revision,p_basis);
  IF manual_site THEN command:=command||jsonb_build_array(true); END IF;
  SELECT after_data INTO prior FROM public.os_audit_logs WHERE target_type='estimate' AND target_id=target.id::text
    AND actor_user_id=p_actor AND action='ESTIMATE_FLOW_REVISION_IMPORTED' AND after_data->>'request_id'=p_request::text;
  IF FOUND THEN
    IF prior->'command' IS DISTINCT FROM command THEN RAISE EXCEPTION 'preliminary_request_conflict' USING ERRCODE='23514'; END IF;
    RETURN prior->'result';
  END IF;
  IF pr.flow_version_id<>p_basis OR target.revision<>p_estimate_revision OR src.revision<>p_source_revision THEN
    RAISE EXCEPTION 'revision_import_stale' USING ERRCODE='40001';
  END IF;
  IF target.confirmation_state<>'confirmed' THEN RAISE EXCEPTION 'preliminary_revision_exists' USING ERRCODE='23514'; END IF;
  IF public.and_os_preliminary_issues(to_jsonb(src))<>'[]'::jsonb THEN
    RAISE EXCEPTION 'revision_import_invalid_source' USING ERRCODE='23514';
  END IF;

  -- Keep the destination identity while carrying the source's stored amounts and item references.
  header_fields:=jsonb_build_object('projectName',target.project_name,'clientName',target.client_name,
    'phone',target.phone,'status',target.status);
  contact_fields:=jsonb_build_object('projectName',target.project_name,'clientName',target.client_name,
    'clientPhone',coalesce(target.phone,''),'clientAddress',coalesce(target.address,''),'estimateStatus',target.status);
  payload:=src.estimate_data||header_fields||jsonb_build_object('address',target.address,
    'inputs',coalesce(src.estimate_data->'inputs','{}'::jsonb)||contact_fields,
    'author',target.estimate_data->'author',
    'customerQuote',src.estimate_data->'customerQuote'||header_fields);
  IF payload ? 'itemBuilder' THEN
    payload:=jsonb_set(payload,'{itemBuilder,actor}',to_jsonb(p_actor),true);
    IF payload#>'{itemBuilder,base,customerQuote}' IS NOT NULL THEN
      payload:=jsonb_set(payload,'{itemBuilder,base,customerQuote}',(payload#>'{itemBuilder,base,customerQuote}')||header_fields);
    END IF;
  ELSIF target.estimate_data ? 'itemBuilder' THEN
    payload:=payload||jsonb_build_object('itemBuilder',jsonb_build_object('schema',1,'actor',p_actor,'selections','[]'::jsonb,
      'manualWorks','[]'::jsonb,'publicRows','[]'::jsonb,'privateRows','[]'::jsonb,'base','{}'::jsonb));
  END IF;

  revision_result:=public.and_os_preliminary_command(p_actor,target.id,'revise',target.revision,p_request,NULL,p_project);
  IF revision_result->>'state' IS DISTINCT FROM 'revising' THEN RAISE EXCEPTION 'estimate_access_denied' USING ERRCODE='42501'; END IF;
  PERFORM set_config('and_os.estimate_revision_import_source',src.id::text,true);
  saved:=public.and_os_save_estimate(p_actor,target.id,(revision_result->>'revision')::bigint,jsonb_build_object(
    'project_name',target.project_name,'client_name',target.client_name,'phone',target.phone,'address',target.address,
    'status',target.status,'area_pyeong',src.area_pyeong,'total_price',src.total_price,'cost_total',src.cost_total,
    'margin_rate',src.margin_rate,'estimate_data',payload));
  PERFORM set_config('and_os.estimate_revision_import_source','',true);
  result:=jsonb_build_object('estimateId',target.id,'sourceId',src.id,'versionNo',revision_result->'versionNo',
    'revision',saved->>'revision','supply',saved->'total_price');
  PERFORM set_config('and_os.estimate_save_actor',p_actor::text,true);
  INSERT INTO public.os_audit_logs(actor_user_id,actor_name,actor_role,action,target_type,target_id,result,before_data,after_data)
  VALUES(p_actor,coalesce(nullif(a.name,''),'이름 미등록'),a.role,'ESTIMATE_FLOW_REVISION_IMPORTED','estimate',target.id::text,
    'SUCCESS',jsonb_build_object('revision',target.revision,'supply',target.total_price),
    jsonb_build_object('revision',saved->>'revision','request_id',p_request,'command',command,'result',result,
      'source_id',src.id,'source_revision',src.revision,'basis_version_id',p_basis,'site_match_admin_confirmed',manual_site));
  PERFORM set_config('and_os.estimate_save_actor','',true);
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.and_os_import_estimate_revision(
  p_actor uuid,p_project uuid,p_source uuid,p_source_revision bigint,p_estimate_revision bigint,p_basis uuid,p_request uuid
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT public.and_os_import_estimate_revision(p_actor,p_project,p_source,p_source_revision,p_estimate_revision,p_basis,p_request,false)
$$;

REVOKE ALL ON FUNCTION public.and_os_revision_source_requires_site_review(public.estimates,public.estimates),
  public.and_os_estimate_revision_review_sources(uuid,uuid),
  public.and_os_import_estimate_revision(uuid,uuid,uuid,bigint,bigint,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.and_os_estimate_revision_review_sources(uuid,uuid),
  public.and_os_import_estimate_revision(uuid,uuid,uuid,bigint,bigint,uuid,uuid,boolean) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
