export function estimateContractInclusions(inputs, fallback = {}) {
  const included = (key, section, otherwise) => typeof inputs?.[key] === "boolean"
    ? inputs[key] && inputs[section] !== false
    : otherwise === true;
  const consent = included("demolitionConsentEnabled", "sectionDemolitionEnabled", fallback.consentIncluded);
  return {
    adminOfficeIncluded: typeof inputs?.demolitionConsentEnabled === "boolean" ? consent : fallback.adminOfficeIncluded === true,
    consentIncluded: consent,
    permitIncluded: included("demolitionPermitEnabled", "sectionDemolitionEnabled", fallback.permitIncluded),
    protectionIncluded: included("interiorProtectionEnabled", "sectionFinishEnabled", fallback.protectionIncluded),
  };
}

export function contractInclusionOptions(inputs, saved = {}) {
  const flags = estimateContractInclusions(inputs, {
    adminOfficeIncluded: saved.admin_tasks?.admin_office_filing_included,
    consentIncluded: saved.admin_tasks?.resident_consent_included,
    permitIncluded: saved.admin_tasks?.permit_filing_included,
    protectionIncluded: saved.protection_options?.existing_finish_protection_included,
  });
  return {
    admin_tasks: {
      admin_office_filing_included: flags.adminOfficeIncluded,
      resident_consent_included: flags.consentIncluded,
      permit_filing_included: flags.permitIncluded,
    },
    protection_options: { existing_finish_protection_included: flags.protectionIncluded },
  };
}
