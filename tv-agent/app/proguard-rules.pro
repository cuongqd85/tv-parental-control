# Keep rules for TVGuard Parental Control (Public Beta Release)
-keep class com.tvguard.parental.data.** { *; }
-keep class com.tvguard.parental.service.** { *; }
-keep class com.tvguard.parental.ui.** { *; }
-keep class * implements com.google.firebase.components.ComponentRegistrar { *; }
-keepattributes Signature, InnerClasses, EnclosingMethod
-dontwarn com.google.zxing.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
