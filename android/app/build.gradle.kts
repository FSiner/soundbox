plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 버전은 화면과 같은 package.json 의 version 을 따른다. versionCode 는 1.2.4 → 10204 에 GitHub 빌드 번호를 붙여
// (10204 × 1000 + 번호) 빌드할 때마다 커진다. 그래야 새 APK 를 지우지 않고 덮어 설치할 수 있다.
val appVersion: String = run {
    val f = rootProject.file("../package.json")
    Regex("\"version\"\\s*:\\s*\"([0-9.]+)\"").find(f.readText())?.groupValues?.get(1) ?: "1.0.0"
}
val appVersionCode: Int = appVersion.split(".").map { it.toIntOrNull() ?: 0 }.let { p ->
    (p.getOrElse(0) { 0 } * 10000) + (p.getOrElse(1) { 0 } * 100) + p.getOrElse(2) { 0 }
} * 1000 + ((System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 0) % 1000)

// 서명: GitHub 비밀 값(SB_KEYSTORE_FILE·SB_KEYSTORE_PASSWORD)이 있으면 늘 같은 열쇠로 서명해서, 새 버전을 지우지 않고 덮어 설치할 수 있다.
val keystoreFile = System.getenv("SB_KEYSTORE_FILE")?.takeIf { it.isNotBlank() && file(it).exists() }
val keystorePassword = System.getenv("SB_KEYSTORE_PASSWORD") ?: ""

android {
    namespace = "app.soundbox"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.soundbox"
        minSdk = 26
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersion
        ndk {
            abiFilters += listOf("arm64-v8a")
        }
    }

    signingConfigs {
        if (keystoreFile != null) {
            create("release") {
                storeFile = file(keystoreFile)
                storePassword = keystorePassword
                keyAlias = "soundbox"
                keyPassword = keystorePassword
                storeType = "PKCS12"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (keystoreFile != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    // 엔진·파이썬·ffmpeg 를 실행 파일로 쓰려면 설치할 때 풀려 있어야 한다.
    packaging {
        jniLibs {
            useLegacyPackaging = true
            keepDebugSymbols += "**/libsoundbox.so"
        }
    }
}

dependencies {
    val ytdl = "0.18.1"
    implementation("io.github.junkfood02.youtubedl-android:library:$ytdl")
    implementation("io.github.junkfood02.youtubedl-android:ffmpeg:$ytdl")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.media:media:1.7.0")
}
