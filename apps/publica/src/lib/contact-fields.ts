export const contactNameLimit = 120;
export const contactEmailLimit = 254;
export const contactPhoneLimit = 32;

function hasControl(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

export function isContactName(value: string) {
  return !!value && value.length <= contactNameLimit && !hasControl(value);
}

export function isContactEmail(value: string) {
  if (value.length > contactEmailLimit || hasControl(value) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)) return false;
  const [local, domain] = value.split("@");
  return local.length <= 64 && !local.startsWith(".") && !local.endsWith(".") && !local.includes("..")
    && domain.split(".").every((label) => label.length <= 63 && /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(label));
}

export function isContactPhone(value: string) {
  if (!value) return true;
  if (value.length > contactPhoneLimit || !/^\+?[\d ().-]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}
