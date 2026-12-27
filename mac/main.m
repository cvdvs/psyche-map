// Psyche Map: a native window around the map. It starts the local server when it opens
// and stops it when it quits. The server listens on this Mac only.
//
// obsidian:// links go to Obsidian. Web links inside a note open in the default browser,
// so the app's own window only ever talks to 127.0.0.1.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString *const kAddress = @"http://127.0.0.1:4640/"; // 4640 is also set in startServer
static const NSTimeInterval kPatience = 10;

@interface AppDelegate : NSObject <NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler>
@property (strong) NSWindow *window;
@property (strong) WKWebView *webView;
@property (strong) NSTask *server;
@property (strong) NSString *logPath;
@property (strong) NSDate *started;
@property BOOL toldUser;
@end

@implementation AppDelegate

// The page says what color its background is, so the title bar matches it. The last one is
// remembered, and the window opens in it.
- (void)applyLook:(NSDictionary *)look {
    unsigned int color = 0xf7f4ee;
    NSString *ground = look[@"ground"];
    if ([ground isKindOfClass:[NSString class]] && ground.length == 7) [[NSScanner scannerWithString:[ground substringFromIndex:1]] scanHexInt:&color];
    self.window.backgroundColor = [NSColor colorWithSRGBRed:((color >> 16) & 255) / 255.0 green:((color >> 8) & 255) / 255.0 blue:(color & 255) / 255.0 alpha:1];
    self.window.appearance = [NSAppearance appearanceNamed:[look[@"dark"] isEqual:@YES] ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (![message.body isKindOfClass:[NSDictionary class]]) return;
    [self applyLook:message.body];
    [[NSUserDefaults standardUserDefaults] setObject:message.body forKey:@"look"];
}

- (void)startServer {
    NSBundle *bundle = [NSBundle mainBundle];
    self.logPath = [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Logs/Psyche Map.log"];
    [[NSFileManager defaultManager] createFileAtPath:self.logPath contents:nil attributes:nil];
    NSFileHandle *log = [NSFileHandle fileHandleForWritingAtPath:self.logPath];

    NSMutableDictionary *env = [[[NSProcessInfo processInfo] environment] mutableCopy];
    env[@"PSYCHE_MAP_APP"] = @"1";
    env[@"PSYCHE_MAP_PORT"] = @"4640"; // the window loads kAddress, so the app ignores "port" in the settings

    self.server = [NSTask new];
    self.server.executableURL = [bundle URLForAuxiliaryExecutable:@"psyche-map-node"];
    self.server.arguments = @[[bundle.resourcePath stringByAppendingPathComponent:@"app/scripts/serve.mjs"]];
    self.server.environment = env;
    self.server.standardOutput = log;
    self.server.standardError = log;
    NSError *error = nil;
    if (![self.server launchAndReturnError:&error]) NSLog(@"server failed to start: %@", error);
}

// The window is up at once; the map loads the moment the server answers.
- (void)waitForServer {
    NSURL *status = [NSURL URLWithString:[kAddress stringByAppendingString:@"api/status"]];
    NSURLRequest *request = [NSURLRequest requestWithURL:status cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:1];
    [[[NSURLSession sharedSession] dataTaskWithRequest:request
                                     completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (!error && ((NSHTTPURLResponse *)response).statusCode == 200) {
                [self.webView loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:kAddress]]];
                return;
            }
            // The server stopped, for example because the atlas was moved. Its last words say why.
            if (!self.server.running) {
                NSAlert *alert = [NSAlert new];
                alert.messageText = @"Psyche Map couldn't start";
                alert.informativeText = [NSString stringWithContentsOfFile:self.logPath encoding:NSUTF8StringEncoding error:nil] ?: @"";
                [alert runModal];
                [NSApp terminate:nil];
                return;
            }
            // The first launch after an update can take a while. Say so, and keep trying.
            if (!self.toldUser && [[NSDate date] timeIntervalSinceDate:self.started] > kPatience) {
                self.toldUser = YES;
                [self.webView loadHTMLString:@"<body style='font:15px sans-serif;color:#7d776c;padding:40px'>"
                    "Psyche Map is still starting. If this doesn't clear, the details are in ~/Library/Logs/Psyche Map.log.</body>" baseURL:nil];
            }
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.05 * NSEC_PER_SEC)),
                           dispatch_get_main_queue(), ^{ [self waitForServer]; });
        });
    }] resume];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
                                                     decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = action.request.URL;
    BOOL local = [url.host isEqual:@"127.0.0.1"] || [url.scheme isEqual:@"about"];
    if (local) { decisionHandler(WKNavigationActionPolicyAllow); return; }
    [[NSWorkspace sharedWorkspace] openURL:url];
    decisionHandler(WKNavigationActionPolicyCancel);
}

- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
                                               forNavigationAction:(WKNavigationAction *)action
                                                    windowFeatures:(WKWindowFeatures *)features {
    if (action.request.URL) [[NSWorkspace sharedWorkspace] openURL:action.request.URL];
    return nil;
}

- (void)reloadMap:(id)sender { [self.webView reload]; }

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSRect visible = [NSScreen mainScreen].visibleFrame;
    NSRect frame = NSInsetRect(visible, MAX(0, (visible.size.width - 1500) / 2), MAX(0, (visible.size.height - 950) / 2));
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                              NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    self.window = [[NSWindow alloc] initWithContentRect:frame styleMask:style backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"Psyche Map";
    self.window.titlebarAppearsTransparent = YES;
    self.window.minSize = NSMakeSize(900, 600);
    [self applyLook:[[NSUserDefaults standardUserDefaults] dictionaryForKey:@"look"]];

    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandler:self name:@"look"];
    self.webView = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:config];
    self.webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    [self.webView setValue:@NO forKey:@"drawsBackground"];
    [self.window.contentView addSubview:self.webView];

    [self.window setFrameAutosaveName:@"PsycheMapMain"];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];

    self.started = [NSDate date];
    [self startServer];
    [self waitForServer];
}

- (void)applicationWillTerminate:(NSNotification *)note {
    if (self.server.running) [self.server terminate];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app { return YES; }
- (BOOL)applicationSupportsSecureRestorableState:(NSApplication *)app { return YES; }

@end

static void buildMenu(void) {
    NSMenu *bar = [NSMenu new];

    NSMenuItem *appItem = [NSMenuItem new];
    [bar addItem:appItem];
    NSMenu *appMenu = [NSMenu new];
    [appMenu addItemWithTitle:@"Hide Psyche Map" action:@selector(hide:) keyEquivalent:@"h"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"Quit Psyche Map" action:@selector(terminate:) keyEquivalent:@"q"];
    appItem.submenu = appMenu;

    // Without these, undo, copy and paste don't reach the page.
    NSMenuItem *editItem = [NSMenuItem new];
    [bar addItem:editItem];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"Edit"];
    [editMenu addItemWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"];
    [editMenu addItemWithTitle:@"Redo" action:@selector(redo:) keyEquivalent:@"Z"];
    [editMenu addItem:[NSMenuItem separatorItem]];
    [editMenu addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
    [editMenu addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
    [editMenu addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
    [editMenu addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
    editItem.submenu = editMenu;

    NSMenuItem *viewItem = [NSMenuItem new];
    [bar addItem:viewItem];
    NSMenu *viewMenu = [[NSMenu alloc] initWithTitle:@"View"];
    [viewMenu addItemWithTitle:@"Reload Map" action:@selector(reloadMap:) keyEquivalent:@"r"];
    [viewMenu addItemWithTitle:@"Enter Full Screen" action:@selector(toggleFullScreen:) keyEquivalent:@"f"];
    viewItem.submenu = viewMenu;

    NSMenuItem *windowItem = [NSMenuItem new];
    [bar addItem:windowItem];
    NSMenu *windowMenu = [[NSMenu alloc] initWithTitle:@"Window"];
    [windowMenu addItemWithTitle:@"Close" action:@selector(performClose:) keyEquivalent:@"w"];
    [windowMenu addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    windowItem.submenu = windowMenu;

    [NSApp setMainMenu:bar];
}

int main(void) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        app.activationPolicy = NSApplicationActivationPolicyRegular;
        buildMenu();
        AppDelegate *delegate = [AppDelegate new];
        app.delegate = delegate;
        [app run];
    }
    return 0;
}
