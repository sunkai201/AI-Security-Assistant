plugins {
    id("com.android.application") version "8.7.3"
    id("org.jetbrains.kotlin.android") version "2.0.21"
}

android {
    buildFeatures { buildConfig = true }
    namespace = "edu.campus.infoassistant"
    compileSdk = 35
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    defaultConfig {
        applicationId = "edu.campus.infoassistant"
        minSdk = 26
        targetSdk = 34
        versionCode = 15
        versionName = "1.3.0"
        val mailClient = providers.gradleProperty("outlookClientId").orElse("").get()
        require(mailClient.isEmpty() || Regex("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}").matches(mailClient))
        buildConfigField("String", "OUTLOOK_CLIENT_ID", "\"" + mailClient + "\"")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        val origin = providers.gradleProperty("analysisOrigin").orElse("http://127.0.0.1:4173").get()
        require(Regex("""https://[a-zA-Z0-9.-]+(:[0-9]+)?|http://127\.0\.0\.1(:[0-9]+)?""").matches(origin))
        buildConfigField("String", "ANALYSIS_ORIGIN", "\"" + origin + "\"")
    }
    buildTypes.getByName("release") {
        val origin = providers.gradleProperty("analysisOrigin").orElse("").get()
        require(origin.isEmpty() || Regex("""https://[a-zA-Z0-9.-]+(:[0-9]+)?""").matches(origin))
        buildConfigField("String", "ANALYSIS_ORIGIN", "\"" + origin + "\"")
    }
    sourceSets["main"].assets.srcDir("../../web")
    buildTypes.create("standalone") {
        initWith(buildTypes.getByName("release"))
        applicationIdSuffix = ".standalone"
        matchingFallbacks += "release"
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}
