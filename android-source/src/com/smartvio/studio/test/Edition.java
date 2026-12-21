package com.smartvio.studio.test;

/**
 * Build-time settings of the shell. This copy is the overseas test build.
 * The mainland China build replaces this file: web-source/scripts/build-shells.cjs writes its own copy
 * from web-source/editions/cn/edition.json, together with the package name, version and legal pages.
 */
final class Edition {
    private Edition() {}
    static final String ID = "global";
    static final String NAME = "Silvio";
    static final String VERSION = "0.27.1";
    static final String HOST = "smartvio-studio-mobile.politecalf5.chatgpt.site";
    static final String START_PATH = "/?v=20261025-v27-workspaces-1";
    static final String TITLE = "Silvio  ·  手机测试版";
    /** Native privacy dialog before the first page load (mainland China app store rules). */
    static final boolean PRIVACY_GATE = false;
    static final String CONSENT_VERSION = "";
    static final String[] CONSENT_POINTS = {};
    /** Bundled legal pages: {id, title, file under assets/legal/}. */
    static final String[][] LEGAL = {};
    static final String ABOUT_TITLE = "Silvio 0.27.1 · iQOO 11 测试版";
    static final String ABOUT_TEXT = "保留访客模式与现有网页功能。麦克风、相机仅在使用对应功能时申请授权。文件导入及保存使用系统文件选择器。\n\n首次加载需要网络；离线内容请先在本 App 内准备。录音与设置仅存于本 App 的网页存储，卸载会移除。重要录音请及时导出。\n\n本版用于真机验收，尚未验证该手机上的蓝牙、MIDI 与音画同步。本包未加入原生 MIDI / BLE 桥，网页设备功能取决于 WebView 和硬件能力；需要时可在浏览器打开。请保持前台录制，无后台录音服务。单个导出文件上限 100 MB。\n\nGoogle / Apple 登录仍取决于服务端正式配置。浏览器登录状态与 App 不共享，访客功能不受影响。";
}
