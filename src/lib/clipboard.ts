import { Toast } from '@douyinfe/semi-ui';

/** Copy text with a graceful fallback for non-secure contexts. */
export async function copyText(text: string, successMessage = '已复制到剪贴板'): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'readonly');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (!ok) throw new Error('copy command rejected');
    }
    Toast.success({ content: successMessage, duration: 1600 });
    return true;
  } catch {
    Toast.error({ content: '复制失败，请手动选择文本复制', duration: 2200 });
    return false;
  }
}
