import { test } from '../../fixtures/coverage';
import { expect } from '@playwright/test';
import { signInAsAdmin } from '../helpers/auth';
import { expectPagePathname } from '../helpers/url-pattern';

const systemTablePages = [
  { path: '/system/user' },
  { path: '/system/role' },
  { path: '/system/permission' },
  { path: '/system/menu' },
  { path: '/system/dept' },
  { path: '/system/post' },
  { path: '/system/dict' },
  { path: '/system/i18n' },
  { path: '/system/session' },
  { path: '/system/login-log' },
  { path: '/system/operation-log' },
] as const;

// 全部列表页已迁移至 SearchToolbar，旧 form-grid FilterPanel 契约无剩余页面。
const filterPanelPages = [] as const;

// SearchToolbar 页面：单行工具栏契约（关键词框 + 即时筛选），无 form-item/action-item 结构。
const searchToolbarPages = [
  '/system/user',
  '/system/role',
  '/system/menu',
  '/system/dept',
  '/system/post',
  '/system/permission',
  '/system/dict',
  '/system/i18n',
  '/system/session',
  '/system/login-log',
  '/system/operation-log',
] as const;

const tableRhythmPages = [
  '/system/user',
  '/system/permission',
  '/system/i18n',
  '/system/login-log',
] as const;

const dialogEntryPages = [
  { path: '/system/user', triggerText: '新增' },
  { path: '/system/role', triggerText: '新增' },
  { path: '/system/menu', triggerText: '新增' },
  { path: '/system/dept', triggerText: '新增' },
  { path: '/system/post', triggerText: '新增' },
  { path: '/system/dict', triggerText: '新增' },
  { path: '/system/i18n', triggerText: '新增' },
] as const;

type ControlBox = {
  backgroundColor: string;
  borderTopStyle: string;
  borderTopWidth: string;
  boxShadow: string;
  height: number;
  outlineStyle: string;
  outlineWidth: string;
} | null;

type DialogControlContract = {
  kind?: string;
  label?: string;
  wrapper: ControlBox;
  inner: ControlBox;
  nestedInput: ControlBox;
};

async function installEmeraldThemePreference(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('pantheon_theme', 'emerald');
  });
}

async function navigateInShell(page: import('@playwright/test').Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app-shell__content')).toBeVisible();
  expectPagePathname(page, path);
}

async function openSystemDialogPage(page: import('@playwright/test').Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app-shell__content')).toBeVisible();
  await expect(page.getByRole('button', { name: '新增', exact: true }).first()).toBeVisible({
    timeout: 20000,
  });
}

function getVisibleDialog(page: import('@playwright/test').Page) {
  return page.locator('.app-dialog:visible').last();
}

async function readVisibleFilterPanelContract(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const visibleFilterPanels = Array.from(document.querySelectorAll<HTMLElement>('.filter-panel'))
      .map((panel) => ({
        panel,
        body: panel.querySelector<HTMLElement>('.filter-panel__body'),
      }))
      .filter(({ body }) => {
        if (!body) {
          return false;
        }
        const rect = body.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });

    const activePanel = visibleFilterPanels.at(-1);
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        height: Math.round(rect.height),
        marginBottom: style.marginBottom,
        paddingTop: style.paddingTop,
        paddingRight: style.paddingRight,
        paddingBottom: style.paddingBottom,
        paddingLeft: style.paddingLeft,
      };
    };

    const isVisible = (element?: HTMLElement | null) => {
      if (!element) {
        return false;
      }
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const controlSelector = [
      '.arco-input-password',
      '.arco-input-number',
      '.arco-select-view',
      '.arco-tree-select-view',
      '.arco-picker',
      '.arco-textarea-wrapper',
      '.arco-input-inner-wrapper',
      'input.arco-input',
    ].join(', ');

    const controls = activePanel?.panel
      ? Array.from(activePanel.panel.querySelectorAll<HTMLElement>(controlSelector)).filter((element) => {
          if (!isVisible(element)) {
            return false;
          }
          if (
            element.matches('input.arco-input') &&
            element.closest('.arco-input-inner-wrapper, .arco-input-password, .arco-input-number')
          ) {
            return false;
          }
          if (
            element.classList.contains('arco-input-inner-wrapper') &&
            element.closest('.arco-input-password, .arco-input-number')
          ) {
            return false;
          }
          return true;
        })
      : [];

    const actionButtons = activePanel?.panel
      ? Array.from(activePanel.panel.querySelectorAll<HTMLElement>('.filter-panel__action-item .arco-btn'))
          .filter((element) => isVisible(element))
      : [];

    return {
      body: read(activePanel?.body),
      firstItem: read(activePanel?.panel?.querySelector<HTMLElement>('.arco-form-item')),
      firstControl: read(controls[0]),
      firstActionButton: read(actionButtons[0]),
    };
  });
}

async function readDialogContract(
  page: import('@playwright/test').Page,
  options: { preserveFocus?: boolean } = {},
) {
  if (!options.preserveFocus) {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
  }
  const dialogLocator = getVisibleDialog(page);
  await expect(dialogLocator).toBeVisible();
  // Wait for the modal open transition to finish instead of a fixed delay.
  await dialogLocator
    .evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
    )
    .catch(() => {});
  return dialogLocator.evaluate((dialog) => {
    const header = dialog.querySelector<HTMLElement>('.arco-modal-header');
    const content = dialog.querySelector<HTMLElement>('.arco-modal-content');
    const footer = dialog.querySelector<HTMLElement>('.arco-modal-footer');
    const submitBar = dialog.querySelector<HTMLElement>('.submit-bar');
    const formSectionTitle = dialog.querySelector<HTMLElement>('.form-section__title');
    const wrapper = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        '.arco-input-password, .arco-input-number, input.arco-input, .arco-select-view, .arco-tree-select-view, .arco-picker, .arco-textarea-wrapper, .arco-input-inner-wrapper',
      ),
    ).find(
      (element) =>
        !(
          element.classList.contains('arco-input-inner-wrapper') &&
          element.closest('.arco-input-password, .arco-input-number')
        ),
    );
    const input = wrapper?.classList.contains('arco-input')
      ? null
      : wrapper?.querySelector<HTMLElement>('.arco-input');
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        alignItems: style.alignItems,
        backgroundColor: style.backgroundColor,
        borderTopStyle: style.borderTopStyle,
        borderTopWidth: style.borderTopWidth,
        bottom: Math.round(rect.bottom),
        boxShadow: style.boxShadow,
        display: style.display,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        height: Math.round(rect.height),
        justifyContent: style.justifyContent,
        left: Math.round(rect.left),
        maxHeight: style.maxHeight,
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        paddingBottom: style.paddingBottom,
        paddingLeft: style.paddingLeft,
        paddingRight: style.paddingRight,
        paddingTop: style.paddingTop,
        right: Math.round(rect.right),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
      };
    };

    return {
      viewportWidth: globalThis.innerWidth,
      viewportHeight: globalThis.innerHeight,
      dialog: read(dialog),
      header: read(header),
      content: read(content),
      footer: read(footer),
      submitBar: read(submitBar),
      formSectionTitle: read(formSectionTitle),
      wrapper: read(wrapper),
      input: read(input),
    };
  });
}

async function readDialogControlContracts(page: import('@playwright/test').Page) {
  const dialogLocator = getVisibleDialog(page);
  await expect(dialogLocator).toBeVisible();
  return dialogLocator.evaluate((dialog) => {
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        borderTopStyle: style.borderTopStyle,
        borderTopWidth: style.borderTopWidth,
        boxShadow: style.boxShadow,
        height: Math.round(rect.height),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    };
    const controls = {
      text: dialog.querySelector<HTMLElement>(
        '.arco-form-item:not(:has(.arco-input-password)):not(:has(.arco-input-number)):not(:has(.arco-textarea-wrapper)):not(:has(.arco-select-view)) .arco-input-inner-wrapper',
      ),
      password: dialog.querySelector<HTMLElement>('.arco-input-password'),
      number: dialog.querySelector<HTMLElement>('.arco-input-number'),
      textarea: dialog.querySelector<HTMLElement>('.arco-textarea-wrapper'),
      select: dialog.querySelector<HTMLElement>('.arco-select-view'),
    };
    return Object.fromEntries(
      Object.entries(controls).map(([key, wrapper]) => {
        const inner =
          key === 'textarea'
            ? wrapper?.querySelector<HTMLElement>('.arco-textarea')
            : wrapper?.querySelector<HTMLElement>('.arco-input-inner-wrapper, .arco-input');
        const nestedInput =
          inner?.classList.contains('arco-input-inner-wrapper') ||
          inner?.classList.contains('arco-input-password')
            ? inner.querySelector<HTMLElement>('.arco-input')
            : inner;
        return [
          key,
          {
            wrapper: read(wrapper),
            inner: read(inner),
            nestedInput: read(nestedInput),
          },
        ];
      }),
    );
  });
}

async function readVisibleControlContracts(
  page: import('@playwright/test').Page,
  rootSelector: string,
) {
  const rootLocator = page.locator(rootSelector).first();
  await expect(rootLocator).toBeVisible();
  return rootLocator.evaluate((root, selector) => {
    const resolvedRoot =
      Array.from(document.querySelectorAll<HTMLElement>(selector)).find((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }) || root;
    const outerSelector = [
      '.arco-input-password',
      '.arco-input-number',
      '.arco-select-view',
      '.arco-tree-select-view',
      '.arco-picker',
      '.arco-textarea-wrapper',
      'textarea.arco-textarea',
      '.arco-input-inner-wrapper',
      'input.arco-input',
    ].join(',');
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        borderTopStyle: style.borderTopStyle,
        borderTopWidth: style.borderTopWidth,
        boxShadow: style.boxShadow,
        height: Math.round(rect.height),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    };
    const isOuterControl = (element: HTMLElement) => {
      if (
        element.matches('input.arco-input, textarea.arco-textarea') &&
        element.closest(
          '.arco-input-inner-wrapper, .arco-input-password, .arco-input-number, .arco-textarea-wrapper',
        )
      ) {
        return false;
      }
      const nestedOuter = element.closest('.arco-input-password, .arco-input-number');
      if (element.classList.contains('arco-input-inner-wrapper') && nestedOuter) {
        return nestedOuter === element;
      }
      return true;
    };
    const kindOf = (element: HTMLElement) => {
      if (element.classList.contains('arco-input-password')) {
        return 'password';
      }
      if (element.classList.contains('arco-input-number')) {
        return 'number';
      }
      if (element.classList.contains('arco-select-view')) {
        return 'select';
      }
      if (element.classList.contains('arco-tree-select-view')) {
        return 'treeSelect';
      }
      if (element.classList.contains('arco-picker')) {
        return 'picker';
      }
      if (element.classList.contains('arco-textarea-wrapper')) {
        return 'textarea';
      }
      if (element.matches('textarea.arco-textarea')) {
        return 'textarea';
      }
      return 'text';
    };
    return Array.from(resolvedRoot.querySelectorAll<HTMLElement>(outerSelector))
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && isOuterControl(element);
      })
      .map((wrapper, index) => {
        const kind = kindOf(wrapper);
        let inner: HTMLElement | null | undefined = null;
        if (!wrapper.matches('input.arco-input, textarea.arco-textarea')) {
          inner =
            kind === 'textarea'
              ? wrapper.querySelector<HTMLElement>('.arco-textarea')
              : wrapper.querySelector<HTMLElement>('.arco-input-inner-wrapper, .arco-input');
        }
        const nestedInput =
          inner?.classList.contains('arco-input-inner-wrapper') ||
          inner?.classList.contains('arco-input-password')
            ? inner.querySelector<HTMLElement>('.arco-input')
            : inner;
        return {
          kind,
          label: `${kind}#${index + 1}`,
          wrapper: read(wrapper),
          inner: read(inner),
          nestedInput: read(nestedInput),
        };
      });
  }, rootSelector);
}

async function readFocusedTextInputContract(
  page: import('@playwright/test').Page,
  rootSelector: string,
) {
  const rootLocator = page.locator(rootSelector).first();
  await expect(rootLocator).toBeVisible();
  return rootLocator.evaluate((root, selector) => {
    const resolvedRoot =
      Array.from(document.querySelectorAll<HTMLElement>(selector)).find((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }) || root;
    const wrappedInput = Array.from(
      resolvedRoot.querySelectorAll<HTMLElement>('.arco-input-inner-wrapper'),
    ).find((element) => {
      const input = element.querySelector<HTMLElement>('.arco-input');
      const rect = element.getBoundingClientRect();
      return Boolean(
        input &&
          rect.width > 0 &&
          rect.height > 0 &&
          !element.closest('.arco-input-password, .arco-input-number'),
      );
    });
    const standaloneInput = Array.from(
      resolvedRoot.querySelectorAll<HTMLElement>('input.arco-input'),
    ).find((element) => {
      const rect = element.getBoundingClientRect();
      return Boolean(
        rect.width > 0 &&
          rect.height > 0 &&
          !element.closest('.arco-input-inner-wrapper, .arco-input-password, .arco-input-number'),
      );
    });
    const wrapper = wrappedInput ?? standaloneInput;
    const input = wrapper?.matches('input.arco-input')
      ? wrapper
      : wrapper?.querySelector<HTMLElement>('.arco-input');
    input?.focus();
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        borderTopStyle: style.borderTopStyle,
        borderTopWidth: style.borderTopWidth,
        boxShadow: style.boxShadow,
        height: Math.round(rect.height),
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    };
    if (wrapper?.matches('input.arco-input')) {
      return {
        wrapper: read(wrapper),
        inner: null,
        nestedInput: null,
      };
    }
    return {
      wrapper: read(wrapper),
      inner: read(input),
      nestedInput: read(input),
    };
  }, rootSelector);
}

async function readRootCssVariables(
  page: import('@playwright/test').Page,
  variableNames: string[],
) {
  return page.evaluate((names) => {
    const style = globalThis.getComputedStyle(document.documentElement);
    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name).trim()]));
  }, variableNames);
}

function expandPaddingValues(value: string) {
  const parts = value.split(/\s+/).filter(Boolean);
  const [top = '0px', right = top, bottom = top, left = right] = parts;
  const normalize = (part: string) => (part === '0' ? '0px' : part);
  return [top, right, bottom, left].map(normalize);
}

function expectSingleLayerDialogControl(
  control: DialogControlContract,
  label: string,
  options: { requireWhiteBackground?: boolean } = {},
) {
  const { requireWhiteBackground = true } = options;
  expect(control.wrapper, label).not.toBeNull();
  if (!control.wrapper) {
    return;
  }
  expect(control.wrapper.borderTopWidth, label).toBe('1px');
  expect(control.wrapper.borderTopStyle, label).toBe('solid');
  if (requireWhiteBackground) {
    expect(control.wrapper.backgroundColor, label).toBe('rgb(255, 255, 255)');
  }
  if (control.inner && control.inner !== control.wrapper) {
    expect(control.inner.borderTopWidth, `${label} inner border`).toBe('0px');
    expect(control.inner.backgroundColor, `${label} inner background`).toBe('rgba(0, 0, 0, 0)');
    expect(control.inner.boxShadow, `${label} inner shadow`).toBe('none');
    expect(control.inner.outlineStyle, `${label} inner outline`).toBe('none');
    expect(control.inner.outlineWidth, `${label} inner outline width`).toBe('0px');
  }
  if (control.nestedInput && control.nestedInput !== control.wrapper) {
    expect(control.nestedInput.borderTopWidth, `${label} nested border`).toBe('0px');
    expect(control.nestedInput.backgroundColor, `${label} nested background`).toBe(
      'rgba(0, 0, 0, 0)',
    );
    expect(control.nestedInput.boxShadow, `${label} nested shadow`).toBe('none');
    expect(control.nestedInput.outlineStyle, `${label} nested outline`).toBe('none');
    expect(control.nestedInput.outlineWidth, `${label} nested outline width`).toBe('0px');
  }
}

test('platform shell breadcrumb and function bars do not clip text or use inset mixed borders', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/user');
  await expect(page.locator('.table-batch-action-bar')).toBeVisible();
  await expect(page.locator('.app-table .arco-table-th').first()).toBeVisible();

  const userShellStyles = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        selector,
        backgroundColor: style.backgroundColor,
        borderColor: style.borderColor,
        borderStyle: style.borderStyle,
        borderWidth: style.borderWidth,
        boxShadow: style.boxShadow,
        cursor: style.cursor,
        height: style.height,
        lineHeight: style.lineHeight,
        overflow: style.overflow,
        paddingLeft: style.paddingLeft,
        paddingRight: style.paddingRight,
        paddingTop: style.paddingTop,
        paddingBottom: style.paddingBottom,
        top: rect.top,
        bottom: rect.bottom,
      };
    };

    return {
      header: read('.app-shell__header'),
      breadcrumb: read('.app-shell__header-breadcrumb'),
      breadcrumbItem: read('.app-shell__header .arco-breadcrumb-item'),
      menuEntry: read('.app-shell__menu .arco-menu-selected .app-shell__menu-entry'),
      tab: read('.app-shell__tab--active'),
      tabLabel: read('.app-shell__tab--active .app-shell__tab-label'),
      batchBar: read('.table-batch-action-bar'),
      batchButton: read('.table-batch-action-bar .arco-btn-text'),
      tableHeader: read('.app-table .arco-table-th'),
    };
  });

  expect(userShellStyles.header?.lineHeight).toBe('normal');
  expect(userShellStyles.breadcrumb?.overflow).toBe('visible');
  expect(userShellStyles.breadcrumb?.lineHeight).toBe('20px');
  expect(userShellStyles.breadcrumbItem?.overflow).toBe('visible');
  expect(userShellStyles.breadcrumbItem?.lineHeight).toBe('24px');
  expect(userShellStyles.breadcrumbItem?.top).toBeGreaterThanOrEqual(
    userShellStyles.breadcrumb!.top - 1,
  );
  expect(userShellStyles.breadcrumbItem?.bottom).toBeLessThanOrEqual(
    userShellStyles.breadcrumb!.bottom + 1,
  );
  expect(userShellStyles.menuEntry?.borderWidth).toBe('0px');
  expect(userShellStyles.menuEntry?.borderStyle).toBe('none');
  expect(userShellStyles.menuEntry?.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(userShellStyles.menuEntry?.paddingLeft).toBe('0px');
  expect(userShellStyles.menuEntry?.paddingRight).toBe('0px');
  expect(userShellStyles.menuEntry?.paddingTop).toBe('0px');
  expect(userShellStyles.menuEntry?.paddingBottom).toBe('0px');
  expect(userShellStyles.menuEntry?.boxShadow).toBe('none');
  expect(userShellStyles.menuEntry?.cursor).toBe('pointer');
  expect(userShellStyles.tab?.boxShadow).toBe('none');
  expect(userShellStyles.tab?.lineHeight).toBe('20px');
  expect(userShellStyles.tab?.borderColor).toBe('rgba(0, 0, 0, 0)');
  expect(userShellStyles.tabLabel?.lineHeight).toBe('20px');
  expect(userShellStyles.batchBar?.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(userShellStyles.batchBar?.borderStyle).not.toContain('inset');
  expect(userShellStyles.batchBar?.boxShadow).toBe('none');
  expect(userShellStyles.batchButton?.borderStyle).toBe('none');
  expect(userShellStyles.tableHeader?.backgroundColor).toBe('rgb(247, 248, 250)');

  await navigateInShell(page, '/system/setting/basic');
  await expect(page.locator('.setting-page__group-nav-item--active')).toBeVisible();
  await expect(page.locator('.arco-tabs-header-nav-rounded')).toHaveCount(0);

  const settingShellStyles = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        selector,
        borderColor: style.borderColor,
        borderStyle: style.borderStyle,
        boxShadow: style.boxShadow,
        height: style.height,
        lineHeight: style.lineHeight,
        overflow: style.overflow,
        top: rect.top,
        bottom: rect.bottom,
      };
    };

    return {
      groupNavItem: read('.setting-page__group-nav-item--active'),
    };
  });

  expect(settingShellStyles.groupNavItem?.borderStyle).toContain('solid');
});

test('setting workspace keeps summary and single-group config view on the shared page rhythm', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/setting');
  await expect(page.locator('.setting-overview-page > .page-header')).toHaveCount(0);
  await expect(page.locator('.governance-summary-bar')).toBeVisible();
  await expect(page.locator('.setting-overview-page__anchor-item').first()).toBeVisible();
  await expect(page.locator('.setting-group-workspace').first()).toBeVisible();
  await expect(page.locator('.setting-group-workspace')).toHaveCount(1);
  await expect(page.locator('.setting-overview-page__anchor-strip[role="tablist"]')).toBeVisible();
  await expect(page.locator('.setting-overview-page__anchor-item[role="tab"][aria-selected="true"]')).toHaveCount(1);
  await expect(page.locator('.setting-page__overview-head')).toHaveCount(0);
  await expect(page.locator('.system-page-hero')).toHaveCount(0);
  await expect(page.locator('.setting-page__governance-stack .side-rail-panel').first()).toBeVisible();
  await expect(page.locator('.setting-overview-page__group-card')).toHaveCount(0);

  const overviewContract = await page.evaluate(() => {
    const summary = document.querySelector<HTMLElement>('.governance-summary-bar');
    const anchorGrid = document.querySelector<HTMLElement>('.setting-overview-page__anchor-strip');
    const anchorItem = document.querySelector<HTMLElement>('.setting-overview-page__anchor-item');
    const anchorTitle = document.querySelector<HTMLElement>('.setting-overview-page__anchor-title');
    const workspace = document.querySelector<HTMLElement>('.setting-group-workspace');
    const sideRailPanel = document.querySelector<HTMLElement>('.setting-page__governance-stack .side-rail-panel');
    const sideRailBody = sideRailPanel?.querySelector<HTMLElement>('.arco-card-body');

    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        display: style.display,
        fontSize: style.fontSize,
        gap: style.gap,
        height: Math.round(rect.height),
        position: style.position,
        paddingTop: style.paddingTop,
        paddingRight: style.paddingRight,
        paddingBottom: style.paddingBottom,
        paddingLeft: style.paddingLeft,
        top: Math.round(rect.top),
      };
    };

    return {
      summary: read(summary),
      anchorGrid: read(anchorGrid),
      anchorItem: read(anchorItem),
      anchorTitle: read(anchorTitle),
      workspace: read(workspace),
      sideRailPanel: read(sideRailPanel),
      sideRailBody: read(sideRailBody),
    };
  });

  expect(overviewContract.summary?.display).toBe('grid');
  expect(overviewContract.summary?.paddingTop).toBe('2px');
  expect(overviewContract.summary?.paddingBottom).toBe('4px');
  expect(overviewContract.anchorGrid?.display).toBe('flex');
  expect(overviewContract.anchorGrid?.gap).toBe('2px');
  expect(overviewContract.anchorItem?.height).toBeLessThanOrEqual(48);
  expect(overviewContract.anchorTitle?.fontSize).toBe('13px');
  expect(overviewContract.workspace?.top).toBeGreaterThan(overviewContract.summary!.top);
  expect(overviewContract.sideRailPanel?.position).toBe('relative');
  expect(overviewContract.sideRailBody?.display).toBe('flex');
  expect(overviewContract.sideRailPanel?.height).toBeGreaterThan(0);
});

test('setting group routes use distinct opened-tab labels', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  await navigateInShell(page, '/system/setting/basic');
  await expect(page.locator('.setting-group-page > .page-header')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '基础信息' })).toBeVisible();
  await expect(page.locator('.app-shell__header').getByRole('listitem').last()).toContainText(
    '基础信息',
  );

  await navigateInShell(page, '/system/setting/platform');
  await expect(page.locator('.setting-group-page > .page-header')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '平台能力' })).toBeVisible();
  await expect(page.locator('.app-shell__header').getByRole('listitem').last()).toContainText(
    '平台能力',
  );

  const settingTabLabels = await page
    .locator('.app-shell__tabs [role="tab"] .app-shell__tab-label')
    .allTextContents();
  expect(settingTabLabels).toEqual(expect.arrayContaining(['基础信息', '平台能力']));
  expect(settingTabLabels.filter((label) => label === '系统设置')).toHaveLength(0);
});

test('high-sensitivity config pages keep a single summary shell without hero walls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  await navigateInShell(page, '/system/modules');
  await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
  await expect(page.locator('.module-manager-page .governance-summary-bar')).toBeVisible();
  await expect(
    page.locator('.system-list__work-actions .module-manager-page__header-actions .arco-btn-primary'),
  ).toBeVisible();
  await expect(page.locator('.system-page-hero')).toHaveCount(0);
  await expect(page.locator('.system-list__hero')).toHaveCount(0);
  await expect(page.locator('.module-manager-page__intro')).toHaveCount(0);
  await expect(page.locator('.module-manager-page__stats')).toHaveCount(0);
  const moduleCssVariables = await readRootCssVariables(page, ['--shell-table-card-padding']);
  const [modulePaddingTop, modulePaddingRight, modulePaddingBottom, modulePaddingLeft] =
    expandPaddingValues(moduleCssVariables['--shell-table-card-padding']);

  const moduleShellContract = await page.evaluate(() => {
    const alert = document.querySelector<HTMLElement>('.module-manager-page__card .arco-alert');
    const tableCard = document.querySelector<HTMLElement>('.module-manager-page__card');
    const tableBody = tableCard?.querySelector<HTMLElement>(':scope > .arco-card-body');
    const table = document.querySelector<HTMLElement>('.module-manager-page .app-table, .module-manager-page .arco-table');
    const empty = document.querySelector<HTMLElement>('.module-manager-page .page-empty');
    const governanceBar = document.querySelector<HTMLElement>('.module-manager-page .governance-summary-bar');
    const metrics = Array.from(
      document.querySelectorAll<HTMLElement>('.module-manager-page .governance-summary-bar__metric'),
    );
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      return {
        backgroundColor: style.backgroundColor,
        borderTopLeftRadius: style.borderTopLeftRadius,
        borderTopRightRadius: style.borderTopRightRadius,
        paddingBottom: style.paddingBottom,
        paddingLeft: style.paddingLeft,
        paddingRight: style.paddingRight,
        paddingTop: style.paddingTop,
      };
    };
    return {
      alertCount: document.querySelectorAll('.module-manager-page__card .arco-alert').length,
      alertDisplay: alert ? globalThis.getComputedStyle(alert).display : null,
      hasDataTable: Boolean(table),
      hasEmptyState: Boolean(empty),
      governanceDisplay: governanceBar
        ? globalThis.getComputedStyle(governanceBar).display
        : null,
      metricCount: metrics.length,
      metricTopOffsets: metrics.map((item) => Math.round(item.getBoundingClientRect().top)),
      tableBody: read(tableBody),
      tableContainer: read(
        table?.querySelector<HTMLElement>('.arco-table-container') ?? empty,
      ),
      firstHeaderBackground: table?.querySelector<HTMLElement>('.arco-table-th')
        ? globalThis.getComputedStyle(table.querySelector<HTMLElement>('.arco-table-th')!).backgroundColor
        : null,
    };
  });

  expect(moduleShellContract.alertCount).toBe(1);
  expect(moduleShellContract.alertDisplay).toBeTruthy();
  expect(moduleShellContract.hasDataTable || moduleShellContract.hasEmptyState).toBeTruthy();
  expect(moduleShellContract.governanceDisplay).toBe('grid');
  expect(moduleShellContract.metricCount).toBe(5);
  expect(new Set(moduleShellContract.metricTopOffsets).size).toBe(1);
  expect(moduleShellContract.tableBody?.paddingTop).toBe(modulePaddingTop);
  expect(moduleShellContract.tableBody?.paddingRight).toBe(modulePaddingRight);
  expect(moduleShellContract.tableBody?.paddingBottom).toBe(modulePaddingBottom);
  expect(moduleShellContract.tableBody?.paddingLeft).toBe(modulePaddingLeft ?? modulePaddingRight);
  if (moduleShellContract.hasDataTable) {
    expect(moduleShellContract.tableContainer?.borderTopLeftRadius).toBe('0px');
    expect(moduleShellContract.tableContainer?.borderTopRightRadius).toBe('0px');
    expect(moduleShellContract.firstHeaderBackground).toBe('rgb(247, 248, 250)');
  }

  await navigateInShell(page, '/system/generator');
  await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
  await expect(page.locator('.generator-wizard__steps')).toBeVisible();
  await expect(page.locator('.system-list__work-actions .arco-btn')).toBeVisible();
  await expect(page.locator('.system-page-hero')).toHaveCount(0);
  await expect(page.locator('.system-list__hero')).toHaveCount(0);

  const generatorShellContract = await page.evaluate(() => {
    const steps = document.querySelector<HTMLElement>('.generator-wizard__steps');
    return {
      topAlertCount: document.querySelectorAll(
        '.generator-wizard-card > .arco-card-body > .arco-alert',
      ).length,
      stepsDisplay: steps ? globalThis.getComputedStyle(steps).display : null,
    };
  });

  expect(generatorShellContract.topAlertCount).toBe(0);
  expect(generatorShellContract.stepsDisplay).toBeTruthy();
});

test('system table pages keep unified table card spacing radius and neutral headers', async ({
  page,
}) => {
  test.slow();
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  for (const pageMeta of systemTablePages) {
    await navigateInShell(page, pageMeta.path);
    await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
    await expect(
      page
        .locator('.system-user-list__function-bar, .governance-summary-bar, .system-list__work-actions')
        .first(),
    ).toBeVisible();
    const cssVariables = await readRootCssVariables(page, ['--shell-table-card-padding']);
    const [tablePaddingTop, tablePaddingRight, tablePaddingBottom, tablePaddingLeft] =
      expandPaddingValues(cssVariables['--shell-table-card-padding']);
    const tableLocator = page.locator('.app-table, .arco-table').first();
    const tableCardBodyLocator = page.locator('.system-list__table-card > .arco-card-body').first();
    if (await tableCardBodyLocator.isVisible().catch(() => false)) {
      await expect(tableCardBodyLocator, pageMeta.path).toBeVisible();
      await expect(tableCardBodyLocator, pageMeta.path).toHaveCSS('padding-top', tablePaddingTop);
      await expect(tableCardBodyLocator, pageMeta.path).toHaveCSS('padding-right', tablePaddingRight);
      await expect(tableCardBodyLocator, pageMeta.path).toHaveCSS(
        'padding-bottom',
        tablePaddingBottom,
      );
      await expect(tableCardBodyLocator, pageMeta.path).toHaveCSS(
        'padding-left',
        tablePaddingLeft ?? tablePaddingRight,
      );
    }
    if (await tableLocator.count()) {
      await expect(tableLocator, pageMeta.path).toBeVisible();
    }

    const tableContract = await page.evaluate(() => {
      const table = document.querySelector<HTMLElement>('.app-table, .arco-table');
      const tableCard = table?.closest<HTMLElement>('.system-list__table-card');
      const body = tableCard?.querySelector<HTMLElement>(':scope > .arco-card-body');
      const container = table?.querySelector<HTMLElement>('.arco-table-container');
      const firstHeader = table?.querySelector<HTMLElement>('.arco-table-th');
      const fixedColumn = table?.querySelector<HTMLElement>(
        '.arco-table-col-fixed-left-last, .arco-table-col-fixed-right-first',
      );
      const scrollContent = table?.querySelector<HTMLElement>('.arco-table-content-scroll');

      const read = (element?: HTMLElement | null) => {
        if (!element) {
          return null;
        }
        const style = globalThis.getComputedStyle(element);
        return {
          backgroundColor: style.backgroundColor,
          borderTopLeftRadius: style.borderTopLeftRadius,
          borderTopRightRadius: style.borderTopRightRadius,
          boxShadow: style.boxShadow,
          paddingBottom: style.paddingBottom,
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
          paddingTop: style.paddingTop,
        };
      };

      return {
        hasDataTable: Boolean(table),
        hasSharedTableCard: Boolean(tableCard),
        body: read(body),
        container: read(container),
        firstHeader: read(firstHeader),
        fixedColumnShadow: fixedColumn
          ? globalThis.getComputedStyle(fixedColumn, '::after').boxShadow
          : 'none',
        scrollBeforeShadow: scrollContent
          ? globalThis.getComputedStyle(scrollContent, '::before').boxShadow
          : 'none',
        scrollAfterShadow: scrollContent
          ? globalThis.getComputedStyle(scrollContent, '::after').boxShadow
          : 'none',
      };
    });

    if (tableContract.hasDataTable) {
      expect(tableContract.container?.borderTopLeftRadius, pageMeta.path).toBe('0px');
      expect(tableContract.container?.borderTopRightRadius, pageMeta.path).toBe('0px');
      expect(tableContract.firstHeader?.backgroundColor, pageMeta.path).toBe('rgb(247, 248, 250)');
      expect(tableContract.fixedColumnShadow, pageMeta.path).toBe('none');
      expect(tableContract.scrollBeforeShadow, pageMeta.path).toBe('none');
      expect(tableContract.scrollAfterShadow, pageMeta.path).toBe('none');
    } else {
      await expect(
        page.locator('.page-empty, .page-loading, .page-error').first(),
        `${pageMeta.path} fallback state`,
      ).toBeVisible();
    }
  }
});

test('system filter panels and governance bars keep one formal rhythm', async ({ page }) => {
  test.slow();
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  for (const path of filterPanelPages) {
    await navigateInShell(page, path);
    await expect(page.locator('.filter-panel .filter-panel__body').first(), `${path} filter panel ready`).toBeVisible({
      timeout: 20000,
    });
    const cssVariables = await readRootCssVariables(page, [
      '--shell-filter-body-padding',
      '--shell-filter-form-item-margin-bottom',
      '--shell-filter-control-min-height',
    ]);
    const filterPanelContract = await readVisibleFilterPanelContract(page);
    const [filterPaddingTop, filterPaddingRight, filterPaddingBottom, filterPaddingLeft] =
      expandPaddingValues(cssVariables['--shell-filter-body-padding']);
    expect(filterPanelContract.body, `${path} visible filter body`).not.toBeNull();
    expect(filterPanelContract.body?.paddingTop, `${path} paddingTop`).toBe(filterPaddingTop);
    expect(filterPanelContract.body?.paddingRight, `${path} paddingRight`).toBe(filterPaddingRight);
    expect(filterPanelContract.body?.paddingBottom, `${path} paddingBottom`).toBe(filterPaddingBottom);
    expect(filterPanelContract.body?.paddingLeft, `${path} paddingLeft`).toBe(
      filterPaddingLeft ?? filterPaddingRight,
    );
    expect(filterPanelContract.firstItem?.marginBottom, `${path} firstItem marginBottom`).toBe(
      cssVariables['--shell-filter-form-item-margin-bottom'],
    );
    expect(filterPanelContract.firstControl?.height, path).toBeGreaterThanOrEqual(
      Number.parseInt(cssVariables['--shell-filter-control-min-height'], 10),
    );
    expect(filterPanelContract.firstActionButton?.height, path).toBeGreaterThanOrEqual(
      Number.parseInt(cssVariables['--shell-filter-control-min-height'], 10),
    );
  }

  // SearchToolbar 试点页：验证工具栏本体与控件最小高度（无 form-item 结构）。
  for (const path of searchToolbarPages) {
    await navigateInShell(page, path);
    await expect(
      page
        .locator('.search-toolbar:visible')
        .last()
        .locator(
          '.search-toolbar__keyword, .search-toolbar__inline .arco-select-view, .search-toolbar__inline .arco-btn',
        )
        .first(),
      `${path} search toolbar ready`,
    ).toBeVisible({ timeout: 20000 });
    const cssVariables = await readRootCssVariables(page, ['--shell-filter-control-min-height']);
    const minHeight = Number.parseInt(cssVariables['--shell-filter-control-min-height'], 10);
    const toolbarContract = await page.evaluate(() => {
      // shell 标签缓存会保留历史页面 DOM，取最后一个可见工具栏（当前页）。
      const toolbar = Array.from(
        document.querySelectorAll<HTMLElement>('.search-toolbar'),
      )
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .at(-1);
      const keyword = toolbar?.querySelector<HTMLElement>(
        '.search-toolbar__keyword .arco-input-inner-wrapper, .search-toolbar__keyword',
      );
      const inlineControl = toolbar?.querySelector<HTMLElement>(
        '.search-toolbar__inline .arco-select-view, .search-toolbar__inline .arco-btn',
      );
      const read = (element?: HTMLElement | null) => {
        if (!element) {
          return null;
        }
        return { height: Math.round(element.getBoundingClientRect().height) };
      };
      return { keyword: read(keyword), inlineControl: read(inlineControl) };
    });
    // keyword 输入是可选能力（如权限工作台只有下拉筛选），存在即校验高度契约。
    expect(
      toolbarContract.keyword || toolbarContract.inlineControl,
      `${path} toolbar has at least one control`,
    ).toBeTruthy();
    if (toolbarContract.keyword) {
      expect(toolbarContract.keyword.height, `${path} keyword height`).toBeGreaterThanOrEqual(
        minHeight,
      );
    }
    if (toolbarContract.inlineControl) {
      expect(
        toolbarContract.inlineControl.height,
        `${path} inline control height`,
      ).toBeGreaterThanOrEqual(minHeight - 2);
    }
  }
});

test('business actions stay in the work area and dialogs use single-layer inputs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/user');

  await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
  await expect(page.locator('.governance-summary-bar')).toBeVisible();
  await expect(page.locator('.system-user-list__hero')).toHaveCount(0);
  await expect(page.locator('.table-batch-action-bar__prefix-actions')).toBeVisible();
  await expect(page.locator('.table-batch-action-bar__prefix-actions').getByText('新增')).toBeVisible();
  await expect(page.locator('.table-batch-action-bar__prefix-actions').getByText('导入')).toBeVisible();
  await expect(page.locator('.table-batch-action-bar__prefix-actions').getByText('导出')).toBeVisible();

  const actionContract = await page.evaluate(() => {
    const summaryBar = document.querySelector<HTMLElement>('.governance-summary-bar');
    const prefixActions = document.querySelector<HTMLElement>(
      '.table-batch-action-bar__prefix-actions',
    );
    const batchBar = document.querySelector<HTMLElement>('.table-batch-action-bar');
    return {
      summaryOutsideBatch: Boolean(summaryBar && !batchBar?.contains(summaryBar)),
      prefixInsideBatch: Boolean(prefixActions && batchBar?.contains(prefixActions)),
      prefixHasCreate: Boolean(
        prefixActions &&
          Array.from(prefixActions.querySelectorAll('button')).some((button) =>
            /新增/.test(button.textContent || ''),
          ),
      ),
      prefixGap: prefixActions ? globalThis.getComputedStyle(prefixActions).gap : null,
    };
  });

  expect(actionContract.summaryOutsideBatch).toBe(true);
  expect(actionContract.prefixInsideBatch).toBe(true);
  expect(actionContract.prefixHasCreate).toBe(true);
  expect(actionContract.prefixGap).toBe('6px 8px');

  await page.locator('.table-batch-action-bar__prefix-actions').getByText('新增').click();
  await expect(page.locator('.app-dialog')).toBeVisible();

  const controlContracts = await readVisibleControlContracts(page, '.app-dialog');
  expect(controlContracts.length).toBeGreaterThanOrEqual(5);
  for (const controlContract of controlContracts) {
    expectSingleLayerDialogControl(
      controlContract,
      `/system/user ${controlContract.label ?? controlContract.kind}`,
    );
  }

  const focusedTextContract = await readFocusedTextInputContract(page, '.app-dialog');
  expectSingleLayerDialogControl(focusedTextContract, '/system/user focused text input');
  expect(focusedTextContract.wrapper?.boxShadow, '/system/user focused wrapper shadow').not.toBe(
    'none',
  );
  if (focusedTextContract.inner) {
    expect(focusedTextContract.inner.boxShadow, '/system/user focused inner shadow').toBe('none');
  }
});

test('narrow mobile layout keeps actions dialogs and states inside the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/user');

  await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
  await expect(page.locator('.governance-summary-bar')).toBeVisible();
  await expect(page.locator('.table-batch-action-bar__prefix-actions')).toBeVisible();

  const mobileContract = await page.evaluate(() => {
    const viewportWidth = globalThis.innerWidth;
    const selectors = [
      '.page-container',
      '.governance-summary-bar',
      '.filter-panel',
      '.system-list__table-card',
      '.table-batch-action-bar',
      '.table-batch-action-bar__prefix-actions',
    ];
    const boxes = selectors.map((selector) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return { selector, exists: false };
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        selector,
        exists: true,
        display: style.display,
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
      };
    });
    return {
      viewportWidth,
      bodyScrollWidth: document.documentElement.scrollWidth,
      boxes,
    };
  });

  expect(mobileContract.bodyScrollWidth).toBeLessThanOrEqual(mobileContract.viewportWidth + 1);
  for (const box of mobileContract.boxes) {
    expect(box.exists, box.selector).toBe(true);
    expect(box.left, box.selector).toBeGreaterThanOrEqual(0);
    expect(box.right, box.selector).toBeLessThanOrEqual(mobileContract.viewportWidth + 1);
  }

  await page.locator('.table-batch-action-bar__prefix-actions').getByText('新增').click();
  await expect(page.locator('.app-dialog')).toBeVisible();
  const dialogContract = await readDialogContract(page);
  expect(dialogContract.dialog?.left).toBeGreaterThanOrEqual(0);
  expect(dialogContract.dialog?.right).toBeLessThanOrEqual(dialogContract.viewportWidth);
  expect(dialogContract.dialog?.bottom).toBeLessThanOrEqual(dialogContract.viewportHeight);
  expect(dialogContract.content?.overflowX).toBe('hidden');
  expect(dialogContract.content?.overflowY).toBe('auto');
  expect(dialogContract.header?.paddingLeft).toBe('16px');
  expect(dialogContract.content?.paddingLeft).toBe('16px');
  expect(dialogContract.footer?.paddingLeft).toBe('16px');
});

test('core system dialogs share modal spacing section and input contracts', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  for (const entry of dialogEntryPages) {
    await navigateInShell(page, entry.path);
    await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
    const createButton = page
      .locator(
        '.system-user-list__function-bar, .table-batch-action-bar__prefix-actions, .dict-page__actions, .system-list__work-actions, .list-header-actions__primary',
      )
      .getByRole('button', { name: entry.triggerText })
      .first();
    await expect(createButton, entry.path).toBeVisible();
    await expect(createButton, entry.path).toBeEnabled();
    await createButton.click();
    const dialogLocator = getVisibleDialog(page);
    await expect(dialogLocator).toBeVisible();
    await dialogLocator.locator('.arco-input-inner-wrapper .arco-input, input.arco-input').first().focus().catch(() => undefined);

    const dialogContract = await readDialogContract(page, { preserveFocus: true });
    expect(dialogContract.dialog?.borderTopWidth, entry.path).toBe('1px');
    expect(dialogContract.header?.height, entry.path).toBeGreaterThanOrEqual(64);
    expect(dialogContract.header?.paddingTop, entry.path).toBe('16px');
    expect(dialogContract.header?.paddingLeft, entry.path).toBe('24px');
    expect(dialogContract.header?.paddingBottom, entry.path).toBe('16px');
    expect(dialogContract.content?.paddingTop, entry.path).toBe('20px');
    expect(dialogContract.content?.paddingRight, entry.path).toBe('24px');
    expect(dialogContract.content?.paddingBottom, entry.path).toBe('24px');
    expect(dialogContract.content?.paddingLeft, entry.path).toBe('24px');
    expect(dialogContract.content?.overflowX, entry.path).toBe('hidden');
    expect(dialogContract.content?.overflowY, entry.path).toBe('auto');
    if (dialogContract.footer) {
      expect(dialogContract.footer.paddingTop, entry.path).toBe('16px');
      expect(dialogContract.footer.paddingRight, entry.path).toBe('24px');
      expect(dialogContract.footer.paddingBottom, entry.path).toBe('20px');
      expect(dialogContract.footer.paddingLeft, entry.path).toBe('24px');
    }
    if (dialogContract.submitBar) {
      // Chromium 158 serializes legacy flex-end as flow-end.
      expect(dialogContract.submitBar.justifyContent, entry.path).toMatch(/^(?:flex|flow)-end$/);
    }
    if (dialogContract.formSectionTitle) {
      expect(dialogContract.formSectionTitle.fontSize, entry.path).toBe('14px');
      expect(Number(dialogContract.formSectionTitle.fontWeight), entry.path).toBeGreaterThanOrEqual(600);
    }
    expect(dialogContract.wrapper?.borderTopWidth, entry.path).toBe('1px');
    if (dialogContract.input) {
      expect(dialogContract.input.borderTopWidth, entry.path).toBe('0px');
      expect(dialogContract.input.backgroundColor, entry.path).toBe('rgba(0, 0, 0, 0)');
      expect(dialogContract.input.boxShadow, entry.path).toBe('none');
      expect(dialogContract.input.outlineStyle, entry.path).toBe('none');
      expect(dialogContract.input.outlineWidth, entry.path).toBe('0px');
    }
    const sampledControlContracts = await readDialogControlContracts(page);
    for (const [controlName, controlContract] of Object.entries(sampledControlContracts)) {
      if (controlContract.wrapper) {
        expectSingleLayerDialogControl(controlContract, `${entry.path} sampled ${controlName}`);
      }
    }
    const visibleControlContracts = await readVisibleControlContracts(page, '.app-dialog');
    expect(visibleControlContracts.length, `${entry.path} visible controls`).toBeGreaterThan(0);
    for (const controlContract of visibleControlContracts) {
      expectSingleLayerDialogControl(
        controlContract,
        `${entry.path} ${controlContract.label ?? controlContract.kind}`,
      );
    }

    await dialogLocator.locator('.arco-modal-close-icon').click();
    await expect(dialogLocator).toHaveCount(0);
  }
});

test('form controls use a single visible focus ring across modal and page surfaces', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  for (const path of filterPanelPages) {
    await navigateInShell(page, path);
    await expect(page.locator('.filter-panel').first(), `${path} filter panel`).toBeVisible();
    const filterContracts = await readVisibleControlContracts(page, '.filter-panel');
    expect(filterContracts.length, `${path} filter controls`).toBeGreaterThan(0);
    for (const controlContract of filterContracts) {
      expectSingleLayerDialogControl(
        controlContract,
        `${path} filter ${controlContract.label ?? controlContract.kind}`,
        { requireWhiteBackground: false },
      );
    }

    const focusedFilterContract = await readFocusedTextInputContract(page, '.filter-panel');
    if (focusedFilterContract.wrapper) {
      expectSingleLayerDialogControl(focusedFilterContract, `${path} focused filter text input`, {
        requireWhiteBackground: false,
      });
      expect(
        focusedFilterContract.wrapper?.boxShadow,
        `${path} focused filter wrapper shadow`,
      ).not.toBe('none');
      if (focusedFilterContract.inner) {
        expect(
          focusedFilterContract.inner.boxShadow,
          `${path} focused filter inner shadow`,
        ).toBe('none');
      }
    }
  }

  await navigateInShell(page, '/system/i18n');
  const createTrigger = page
    .locator('.table-batch-action-bar__prefix-actions')
    .getByRole('button', { name: '新增' })
    .first();
  await expect(createTrigger).toBeVisible();
  await expect(createTrigger).toBeEnabled();
  await createTrigger.click();
  await expect(page.locator('.app-dialog')).toBeVisible();
  await expect(page.locator('.app-dialog .arco-select-view').first()).toBeVisible();
  const focusedDialogContract = await readFocusedTextInputContract(page, '.app-dialog');
  expect(focusedDialogContract.wrapper, '/system/i18n dialog focused wrapper').not.toBeNull();
  expectSingleLayerDialogControl(focusedDialogContract, '/system/i18n dialog focused text input');
  expect(
    focusedDialogContract.wrapper?.boxShadow,
    '/system/i18n dialog focused wrapper shadow',
  ).not.toBe('none');
  if (focusedDialogContract.inner) {
    expect(
      focusedDialogContract.inner.boxShadow,
      '/system/i18n dialog focused inner shadow',
    ).toBe('none');
  }
});

test('emerald theme dialogs keep themed select focus and single-line authorization headers', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await installEmeraldThemePreference(page);
  await signInAsAdmin(page);

  await navigateInShell(page, '/system/role');
  const createTrigger = page
    .locator('.table-batch-action-bar__prefix-actions')
    .getByRole('button', { name: '新增' })
    .first();
  await expect(createTrigger).toBeVisible();
  await createTrigger.click();
  const roleDialog = page.locator('.app-dialog').first();
  await expect(roleDialog).toBeVisible();

  const roleStatusSelect = roleDialog
    .locator('.arco-form-item')
    .filter({ hasText: /状态|Status/i })
    .locator('.arco-select')
    .first();
  const roleStatusView = roleStatusSelect.locator('.arco-select-view');
  await expect(roleStatusView).toBeVisible();
  await roleStatusView.click();
  await expect(roleStatusSelect).toHaveClass(/arco-select-open/);
  // Wait for the focus/open border transition to finish instead of a fixed delay.
  await roleStatusView
    .evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
    )
    .catch(() => {});
  const roleStatusContract = await roleStatusView.evaluate((view) => {
    const style = globalThis.getComputedStyle(view);
    return {
      borderTopColor: style.borderTopColor,
      boxShadow: style.boxShadow,
    };
  });
  expect(roleStatusContract.borderTopColor).toBeTruthy();
  expect(roleStatusContract.boxShadow).not.toContain('190, 218, 255');
  expect(roleStatusContract.boxShadow).not.toBe('none');

  const authorizationHeaderMetrics = await roleDialog.evaluate((dialog) => {
    return Array.from(
      dialog.querySelectorAll<HTMLElement>('.dialog-grid-card .arco-card-header-title'),
    )
      .slice(0, 3)
      .map((header) => {
        const text = header.querySelector<HTMLElement>('.arco-typography');
        const titleStyle = globalThis.getComputedStyle(header);
        const textStyle = text ? globalThis.getComputedStyle(text) : null;
        const lineHeight = Number.parseFloat(textStyle?.lineHeight || '0');
        const height = text?.getBoundingClientRect().height || 0;
        return {
          whiteSpace: textStyle?.whiteSpace ?? null,
          lines: lineHeight > 0 ? Math.round(height / lineHeight) : 0,
          headerOverflow: titleStyle.overflow,
        };
      });
  });
  expect(authorizationHeaderMetrics).toHaveLength(3);
  for (const metric of authorizationHeaderMetrics) {
    expect(metric.whiteSpace).toBe('nowrap');
    expect(metric.lines).toBeLessThanOrEqual(1);
    expect(metric.headerOverflow).toBe('hidden');
  }

  await roleDialog.locator('.arco-modal-close-icon').click();
  await expect(page.locator('.app-dialog')).toHaveCount(0);

  await openSystemDialogPage(page, '/system/menu');
  const menuCreateTrigger = page.getByRole('button', { name: '新增', exact: true }).first();
  await expect(menuCreateTrigger).toBeVisible();
  await menuCreateTrigger.click();
  const menuDialog = page.locator('.app-dialog').first();
  await expect(menuDialog).toBeVisible();

  const treeSelectContract = await menuDialog.evaluate((dialog) => {
    const control = dialog.querySelector<HTMLElement>('.arco-tree-select-view');
    const style = control ? globalThis.getComputedStyle(control) : null;
    return {
      borderTopWidth: style?.borderTopWidth ?? null,
      borderTopStyle: style?.borderTopStyle ?? null,
      backgroundColor: style?.backgroundColor ?? null,
    };
  });
  expect(treeSelectContract.borderTopWidth).toBe('1px');
  expect(treeSelectContract.borderTopStyle).toBe('solid');
  expect(treeSelectContract.backgroundColor).toBe('rgb(255, 255, 255)');
});

test('governance drawers share overlay spacing and surface contracts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/user');

  const drawerTrigger = page.getByRole('button', { name: '治理摘要' }).first();
  await expect(drawerTrigger).toBeVisible();
  await drawerTrigger.click();
  await expect(page.locator('.app-drawer')).toBeVisible();

  const drawerContract = await page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>('.app-drawer');
    const readElement = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        borderTopStyle: style.borderTopStyle,
        borderTopWidth: style.borderTopWidth,
        boxShadow: style.boxShadow,
        height: Math.round(rect.height),
        paddingBottom: style.paddingBottom,
        paddingLeft: style.paddingLeft,
        paddingRight: style.paddingRight,
        paddingTop: style.paddingTop,
      };
    };
    const read = (selector: string) => readElement(drawer?.querySelector<HTMLElement>(selector));

    return {
      appDrawerClassName: drawer?.className ?? null,
      shell: readElement(drawer),
      content: read('.arco-drawer-content'),
      header: read('.arco-drawer-header'),
      body: read('.arco-drawer-body, .arco-drawer-content'),
      summaryCard: read('.governance-insight-drawer__summary'),
    };
  });

  expect(drawerContract.shell?.borderTopWidth).toBe('1px');
  expect(drawerContract.shell?.borderTopStyle).toBe('solid');
  expect(drawerContract.shell?.boxShadow).not.toBe('none');
  expect(drawerContract.header?.height).toBeGreaterThanOrEqual(64);
  expect(drawerContract.header?.paddingLeft).toBe('24px');
  expect(drawerContract.header?.paddingRight).toBe('24px');
  expect(drawerContract.body?.paddingTop).toBe('20px');
  expect(drawerContract.body?.paddingRight).toBe('24px');
  expect(drawerContract.body?.paddingBottom).toBe('24px');
  expect(drawerContract.body?.paddingLeft).toBe('24px');
  expect(drawerContract.summaryCard?.backgroundColor).toBe('rgb(255, 255, 255)');
});

test('user create dialog role multi-select keeps a single focus ring', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/user');

  const createTrigger = page.getByRole('button', { name: '新增', exact: true }).first();
  await expect(createTrigger).toBeVisible();
  await createTrigger.click();

  const dialog = page.locator('.app-dialog').first();
  await expect(dialog).toBeVisible();

  const roleSelectView = dialog.locator('.system-user-list__role-field .arco-select-view');
  await roleSelectView.click();
  await page.locator('.arco-select-option').first().click();

  const roleFocusContract = await dialog
    .locator('.system-user-list__role-field')
    .evaluate((field) => {
      const selectView = field.querySelector<HTMLElement>('.arco-select-view');
      const inputTag = field.querySelector<HTMLElement>('.arco-input-tag');
      const suffix = field.querySelector<HTMLElement>('.arco-select-suffix');
      const arrowIcon = field.querySelector<HTMLElement>('.arco-select-arrow-icon');
      const read = (element?: HTMLElement | null) => {
        if (!element) {
          return null;
        }
        const style = globalThis.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          borderTopWidth: style.borderTopWidth,
          borderTopStyle: style.borderTopStyle,
          boxShadow: style.boxShadow,
          outlineWidth: style.outlineWidth,
          outlineStyle: style.outlineStyle,
          top: rect.top,
          height: rect.height,
        };
      };
      const nestedInput = field.querySelector<HTMLInputElement>('.arco-input-tag-input');
      return {
        selectView: read(selectView),
        inputTag: read(inputTag),
        nestedInput: read(nestedInput),
        suffix: read(suffix),
        arrowIcon: read(arrowIcon),
      };
    });

  expect(roleFocusContract.selectView?.borderTopWidth).toBe('1px');
  expect(roleFocusContract.selectView?.borderTopStyle).toBe('solid');
  expect(roleFocusContract.selectView?.boxShadow).not.toBe('none');
  expect(roleFocusContract.inputTag?.borderTopWidth).toBe('0px');
  expect(roleFocusContract.inputTag?.borderTopStyle).toBe('none');
  expect(roleFocusContract.inputTag?.boxShadow).toBe('none');
  expect(roleFocusContract.nestedInput?.outlineWidth).toBe('0px');
  expect(roleFocusContract.nestedInput?.outlineStyle).toBe('none');
  expect(roleFocusContract.nestedInput?.boxShadow).toBe('none');
  expect(roleFocusContract.selectView).not.toBeNull();
  expect(roleFocusContract.arrowIcon).not.toBeNull();
  if (roleFocusContract.selectView && roleFocusContract.arrowIcon) {
    const selectCenter =
      roleFocusContract.selectView.top + roleFocusContract.selectView.height / 2;
    const arrowCenter =
      roleFocusContract.arrowIcon.top + roleFocusContract.arrowIcon.height / 2;
    expect(Math.abs(selectCenter - arrowCenter)).toBeLessThanOrEqual(1.5);
  }
});

test('login-log page keeps the shared governance + batch bar rhythm', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/login-log');

  // 1) 摘要条：迁移到 GovernanceSummaryBar（eyebrow + title 两行，无 description 第三行）
  const summaryBar = page.locator('.auth-login-log-page__hero').first();
  await expect(summaryBar).toBeVisible();
  await expect(summaryBar.locator('.governance-summary-bar__title-row')).toBeVisible();

  // 2) 批量条：GovernanceCleanupBar（--governance 修饰，2026-07-20 恢复手动清理入口），
  //    左 meta（清理+导出）/ 右 actions（选择+批量删除）视觉对齐
  const batchBar = page.locator('.auth-login-log-page__table-card .table-batch-action-bar').first();
  await expect(batchBar).toBeVisible();
  await expect(batchBar).toHaveClass(/table-batch-action-bar--governance/);
  await expect(batchBar.getByRole('button', { name: '清理日志', exact: true })).toBeVisible();

  const contract = await batchBar.evaluate((bar) => {
    const main = bar.querySelector<HTMLElement>('.table-batch-action-bar__main');
    const metaLead = bar.querySelector<HTMLElement>(
      '.table-batch-action-bar__meta .arco-select-view, .table-batch-action-bar__meta .arco-input-inner-wrapper, .table-batch-action-bar__meta .arco-btn',
    );
    const actionLead = bar.querySelector<HTMLElement>(
      '.table-batch-action-bar__actions .arco-btn, .table-batch-action-bar__actions .arco-select-view',
    );
    const read = (element?: HTMLElement | null) => {
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        alignItems: style.alignItems,
        height: Math.round(rect.height),
        top: rect.top,
      };
    };
    const metaRect = metaLead?.getBoundingClientRect() ?? null;
    const actionRect = actionLead?.getBoundingClientRect() ?? null;
    return {
      main: read(main),
      metaLead: read(metaLead),
      actionLead: read(actionLead),
      centerDelta:
        metaRect && actionRect
          ? Math.abs(metaRect.top + metaRect.height / 2 - (actionRect.top + actionRect.height / 2))
          : null,
    };
  });

  expect(contract.main?.alignItems).toBe('center');
  expect(contract.metaLead).not.toBeNull();
  expect(contract.actionLead).not.toBeNull();
  expect(contract.centerDelta).not.toBeNull();
  if (contract.centerDelta !== null) {
    expect(contract.centerDelta).toBeLessThanOrEqual(3);
  }
});

test('empty loading error and destructive controls keep shared visual semantics', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/user');

  await page.evaluate(() => {
    const host = document.createElement('div');
    host.setAttribute('data-testid', 'visual-state-fixtures');
    host.innerHTML = `
      <div class="page-loading"><div class="arco-spin"></div></div>
      <div class="page-empty"><div class="page-empty__inner">empty</div></div>
    `;
    document.body.appendChild(host);
  });

  const stateContract = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return null;
      }
      const style = globalThis.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        borderTopStyle: style.borderTopStyle,
        borderTopWidth: style.borderTopWidth,
        display: style.display,
        height: Math.round(rect.height),
        justifyContent: style.justifyContent,
        lineHeight: style.lineHeight,
        paddingTop: style.paddingTop,
        width: Math.round(rect.width),
      };
    };
    return {
      loading: read('[data-testid="visual-state-fixtures"] .page-loading'),
      empty: read('[data-testid="visual-state-fixtures"] .page-empty'),
      emptyInner: read('[data-testid="visual-state-fixtures"] .page-empty__inner'),
    };
  });

  expect(stateContract.loading?.height).toBeGreaterThanOrEqual(240);
  expect(stateContract.loading?.display).toBe('flex');
  expect(stateContract.loading?.justifyContent).toBe('center');
  expect(stateContract.empty?.height).toBeGreaterThanOrEqual(220);
  expect(stateContract.empty?.paddingTop).toBe('16px');
  expect(stateContract.emptyInner?.borderTopStyle).toBe('dashed');
  await page.locator('[data-testid="visual-state-fixtures"]').evaluate((element) => {
    element.remove();
  });

  await navigateInShell(page, '/system/user/not-a-number');
  await expect(page.locator('.app-shell__content .page-empty').first()).toBeVisible();
  await navigateInShell(page, '/system/user');
  await expect(page.locator('.system-user-list__table-card .app-table')).toBeVisible();

  const destructiveContract = await page.evaluate(() => {
    const listRoot = document.querySelector<HTMLElement>('.page-container') || document;
    const buttons = Array.from(listRoot.querySelectorAll<HTMLElement>('.arco-btn')).filter(
      (button) => {
        const rect = button.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          !button.hasAttribute('disabled') &&
          /删除|delete/i.test(button.textContent || '')
        );
      },
    );
    return buttons.map((button) => {
      const style = globalThis.getComputedStyle(button);
      return {
        text: button.textContent?.trim() || '',
        hasDangerClass: Array.from(button.classList).some((className) =>
          className.includes('danger'),
        ),
        color: style.color,
      };
    });
  });

  for (const button of destructiveContract) {
    expect(button.hasDangerClass, button.text).toBe(true);
  }
});

test('dict management keeps both tabs on the shared list rhythm', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await navigateInShell(page, '/system/dict');
  await expect(page.locator('.page-container > .page-header')).toHaveCount(0);
  await expect(page.locator('.dict-page__governance-bar')).toBeVisible();
  await expect(page.locator('.dict-page__governance-bar').locator('.dict-workbench__context-card')).toHaveCount(0);

  const readDictTabContract = async () =>
    page.evaluate(() => {
      const governanceBar = document.querySelector<HTMLElement>('.dict-page__governance-bar');
      const activePanel =
        document.querySelector<HTMLElement>('.arco-tabs-content-item-active') ||
        document.querySelector<HTMLElement>('.arco-tabs-pane-active');
      const contextCard = activePanel?.querySelector<HTMLElement>('.dict-workbench__context-card');
      const filterBody = activePanel?.querySelector<HTMLElement>('.filter-panel__body');
      const firstItem = activePanel?.querySelector<HTMLElement>('.filter-panel .arco-form-item');
      const firstControl = activePanel?.querySelector<HTMLElement>(
        '.filter-panel .arco-input-inner-wrapper, .filter-panel .arco-input, .filter-panel .arco-select-view, .filter-panel .arco-tree-select-view, .filter-panel .arco-picker',
      );
      const listActions = activePanel?.querySelector<HTMLElement>('.list-header-actions');
      const listActionsPrimary = activePanel?.querySelector<HTMLElement>(
        '.list-header-actions__primary',
      );
      const batchBar = activePanel?.querySelector<HTMLElement>('.table-batch-action-bar');
      const appTable = activePanel?.querySelector<HTMLElement>('.app-table');
      const tableContainer = activePanel?.querySelector<HTMLElement>(
        '.app-table .arco-table-container',
      );

      const read = (element?: HTMLElement | null) => {
        if (!element) {
          return null;
        }
        const style = globalThis.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          alignItems: style.alignItems,
          borderTopLeftRadius: style.borderTopLeftRadius,
          display: style.display,
          gap: style.gap,
          height: Math.round(rect.height),
          justifyContent: style.justifyContent,
          marginBottom: style.marginBottom,
          paddingBottom: style.paddingBottom,
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
          paddingTop: style.paddingTop,
        };
      };

      return {
        governanceTop: governanceBar ? Math.round(governanceBar.getBoundingClientRect().top) : null,
        governancePaddingTop: governanceBar ? globalThis.getComputedStyle(governanceBar).paddingTop : null,
        governancePaddingBottom: governanceBar
          ? globalThis.getComputedStyle(governanceBar).paddingBottom
          : null,
        contextTop: contextCard ? Math.round(contextCard.getBoundingClientRect().top) : null,
        filterTop: filterBody ? Math.round(filterBody.getBoundingClientRect().top) : null,
        hasSharedSystemTable: Boolean(appTable?.classList.contains('system-list__table')),
        hasVisibleTable: Boolean(appTable),
        filterBody: read(filterBody),
        firstItem: read(firstItem),
        firstControl: read(firstControl),
        listActions: read(listActions),
        listActionsPrimary: read(listActionsPrimary),
        batchBar: read(batchBar),
        tableContainer: read(tableContainer),
      };
    });
  await expect(page.locator('.arco-tabs-content-item-active .filter-panel, .arco-tabs-pane-active .filter-panel').first()).toBeVisible();
  const cssVariables = await readRootCssVariables(page, [
    '--shell-filter-body-padding',
    '--shell-filter-form-item-margin-bottom',
    '--shell-filter-control-min-height',
  ]);
  const [filterPaddingTop, filterPaddingRight, , filterPaddingLeft] =
    expandPaddingValues(cssVariables['--shell-filter-body-padding']);

  // 一次性 DOM 快照前先等共享表格挂载：慢环境下表格晚于筛选面板渲染，
  // 否则 hasSharedSystemTable 会在挂载窗口内被误判为 false。
  await expect(
    page
      .locator(
        '.arco-tabs-content-item-active .app-table.system-list__table, .arco-tabs-pane-active .app-table.system-list__table',
      )
      .first(),
  ).toBeVisible();
  const typeTabContract = await readDictTabContract();
  expect(typeTabContract.governancePaddingTop).toBe('2px');
  expect(typeTabContract.governancePaddingBottom).toBe('4px');
  expect(typeTabContract.hasSharedSystemTable).toBe(true);
  // SearchToolbar：单行工具栏，只校验体与控件最小高度（无 form-item 结构）。
  expect(typeTabContract.filterBody?.paddingTop).toBe(filterPaddingTop);
  expect(typeTabContract.filterBody?.paddingRight).toBe(filterPaddingRight);
  expect(typeTabContract.filterBody?.paddingLeft).toBe(filterPaddingLeft ?? filterPaddingRight);
  expect(typeTabContract.firstControl?.height).toBeGreaterThanOrEqual(
    Number.parseInt(cssVariables['--shell-filter-control-min-height'], 10),
  );
  expect(typeTabContract.listActions?.justifyContent).toBe('space-between');
  expect(typeTabContract.listActionsPrimary?.justifyContent).toMatch(/^(?:flex|flow)-end$/);
  expect(typeTabContract.batchBar?.display).toBe('grid');
  expect(typeTabContract.tableContainer?.borderTopLeftRadius).toBe('0px');

  await page.getByRole('tab', { name: '字典项' }).click();
  await expect(page.locator('.dict-workbench__context-card')).toBeVisible();
  await expect(page.locator('.arco-tabs-content-item-active .filter-panel, .arco-tabs-pane-active .filter-panel').first()).toBeVisible();

  const itemTabContract = await readDictTabContract();
  expect(itemTabContract.hasSharedSystemTable || !itemTabContract.hasVisibleTable).toBe(true);
  expect(itemTabContract.contextTop).not.toBeNull();
  expect(itemTabContract.filterTop).not.toBeNull();
  if (itemTabContract.contextTop !== null && itemTabContract.filterTop !== null) {
    expect(itemTabContract.contextTop).toBeLessThan(itemTabContract.filterTop);
  }
  expect(itemTabContract.filterBody?.paddingTop).toBe(filterPaddingTop);
  expect(itemTabContract.filterBody?.paddingRight).toBe(filterPaddingRight);
  expect(itemTabContract.filterBody?.paddingLeft).toBe(filterPaddingLeft ?? filterPaddingRight);
  expect(itemTabContract.firstControl?.height).toBeGreaterThanOrEqual(
    Number.parseInt(cssVariables['--shell-filter-control-min-height'], 10),
  );
  expect(itemTabContract.listActions?.justifyContent).toBe('space-between');
  expect(itemTabContract.listActionsPrimary?.justifyContent).toMatch(/^(?:flex|flow)-end$/);
  if (itemTabContract.hasVisibleTable) {
    expect(itemTabContract.batchBar?.display).toBe('grid');
    expect(itemTabContract.tableContainer?.borderTopLeftRadius).toBe('0px');
  }
});

test('table heads actions and pagination keep one shared operational rhythm', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);

  for (const path of tableRhythmPages) {
    await navigateInShell(page, path);
    const tableLocator = page.locator('.app-table').first();
    await expect(tableLocator, `${path} primary table`).toBeVisible();

    const cssVariables = await readRootCssVariables(page, [
      '--shell-action-bar-min-height',
      '--shell-table-head-gap',
    ]);
    await page.waitForFunction(() => {
      return Array.from(
        document.querySelectorAll<HTMLElement>(
          '.system-list__work-actions .arco-btn, .list-header-actions .arco-btn, .table-batch-action-bar .arco-btn',
        ),
      ).some((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
    });

    const contract = await page.evaluate(() => {
      const pageRoot = document.querySelector<HTMLElement>('.page-container') || document.body;
      const table = document.querySelector<HTMLElement>('.app-table');
      const tableHead = pageRoot.querySelector<HTMLElement>('.system-list__table-head');
      const listActions = pageRoot.querySelector<HTMLElement>('.list-header-actions');
      const paginationShell = table?.querySelector<HTMLElement>('.arco-table-pagination');
      const activePaginationItem = table?.querySelector<HTMLElement>('.arco-pagination-item-active');
      const pageSizeSelect = table?.querySelector<HTMLElement>(
        '.arco-pagination-option .arco-select-view, .arco-pagination-options .arco-select-view',
      );

      const read = (element?: HTMLElement | null) => {
        if (!element) {
          return null;
        }
        const style = globalThis.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          alignItems: style.alignItems,
          backgroundColor: style.backgroundColor,
          borderTopWidth: style.borderTopWidth,
          borderTopStyle: style.borderTopStyle,
          borderTopColor: style.borderTopColor,
          borderRadius: style.borderRadius,
          gap: style.gap,
          height: Math.round(rect.height),
          justifyContent: style.justifyContent,
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
        };
      };

      return {
        tableHead: read(tableHead),
        listActions: read(listActions),
        paginationShell: read(paginationShell),
        activePaginationItem: read(activePaginationItem),
        pageSizeSelect: read(pageSizeSelect),
      };
    });
    const utilityButtonContract = await page.evaluate(() => {
      const button = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.system-list__work-actions .arco-btn, .list-header-actions .arco-btn, .table-batch-action-bar .arco-btn',
        ),
      ).find((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      if (!button) {
        return null;
      }
      const style = globalThis.getComputedStyle(button);
      const rect = button.getBoundingClientRect();
      return {
        borderRadius: style.borderRadius,
        height: Math.round(rect.height),
      };
    });

    if (contract.tableHead) {
      expect(contract.tableHead.alignItems, `${path} table head align`).toBe('center');
      expect(contract.tableHead.gap, `${path} table head gap`).toBe(
        cssVariables['--shell-table-head-gap'],
      );
    }

    if (contract.listActions) {
      expect(contract.listActions.alignItems, `${path} list actions align`).toBe('center');
    }

    if (utilityButtonContract) {
      expect(utilityButtonContract.height, `${path} utility button height`).toBeGreaterThanOrEqual(
        Number.parseInt(cssVariables['--shell-action-bar-min-height'], 10),
      );
      expect(utilityButtonContract.borderRadius, `${path} utility button radius`).toBe('4px');
    }

    if (contract.paginationShell) {
      expect(contract.paginationShell.justifyContent, `${path} pagination justify`).toMatch(
        /^(?:flex|flow)-end$/,
      );
      expect(contract.paginationShell.borderTopWidth, `${path} pagination divider`).toBe('1px');
      expect(contract.paginationShell.borderTopStyle, `${path} pagination divider style`).toBe(
        'solid',
      );
      expect(contract.activePaginationItem, `${path} active pagination item`).not.toBeNull();
      if (contract.activePaginationItem) {
        expect(
          contract.activePaginationItem.borderRadius,
          `${path} active pagination radius`,
        ).toBe('9px');
        expect(
          contract.activePaginationItem.backgroundColor,
          `${path} active pagination background`,
        ).not.toBe('rgba(0, 0, 0, 0)');
      }

      expect(contract.pageSizeSelect, `${path} page size select`).not.toBeNull();
      if (contract.pageSizeSelect) {
        expect(contract.pageSizeSelect.height, `${path} page size select height`).toBe(30);
      }
    }
  }
});
