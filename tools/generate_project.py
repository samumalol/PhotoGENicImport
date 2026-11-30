"""Generate the checked-in Xcode project using Python only; no XcodeGen dependency."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
objects = {}


def uid(name):
    return hashlib.sha256(name.encode()).hexdigest()[:24].upper()


def obj(label, isa, **fields):
    key = uid(label)
    objects[key] = {"isa": isa, **fields}
    return key


def config_list(name, common):
    configs = []
    for mode in ("Debug", "Release"):
        settings = dict(common)
        settings.update({"SWIFT_OPTIMIZATION_LEVEL": "-Onone" if mode == "Debug" else "-O",
                         "DEBUG_INFORMATION_FORMAT": "dwarf" if mode == "Debug" else "dwarf-with-dsym"})
        if mode == "Debug":
            settings.update({"ENABLE_TESTABILITY": "YES", "SWIFT_ACTIVE_COMPILATION_CONDITIONS": "DEBUG"})
        configs.append(obj(name + mode, "XCBuildConfiguration", name=mode, buildSettings=settings))
    return obj(name + "configs", "XCConfigurationList", buildConfigurations=configs,
               defaultConfigurationIsVisible="0", defaultConfigurationName="Release")


def sources(folder):
    refs, builds = [], []
    for path in sorted((ROOT / folder).glob("*.swift")):
        ref = obj(str(path.relative_to(ROOT)), "PBXFileReference", lastKnownFileType="sourcecode.swift",
                  path=path.name, sourceTree="<group>")
        refs.append(ref)
        builds.append(obj("build" + str(path.relative_to(ROOT)), "PBXBuildFile", fileRef=ref))
    return refs, builds


def encode(value, depth=0):
    indent = "\t" * depth
    if isinstance(value, dict):
        return "{\n" + "".join(indent + "\t" + json.dumps(k) + " = " + encode(v, depth + 1) + ";\n" for k, v in value.items()) + indent + "}"
    if isinstance(value, list):
        return "(\n" + "".join(indent + "\t" + encode(v, depth + 1) + ",\n" for v in value) + indent + ")"
    return json.dumps(str(value))


def main():
    app_refs, app_builds = sources("PhotoGENicImport")
    test_refs, test_builds = sources("PhotoGENicImportTests")
    plist = obj("plist", "PBXFileReference", lastKnownFileType="text.plist.xml", path="Info.plist", sourceTree="<group>")
    app_group = obj("appgroup", "PBXGroup", children=app_refs + [plist], path="PhotoGENicImport", sourceTree="<group>")
    test_group = obj("testgroup", "PBXGroup", children=test_refs, path="PhotoGENicImportTests", sourceTree="<group>")
    app_product = obj("appproduct", "PBXFileReference", explicitFileType="wrapper.application", path="PhotoGENicImport.app", sourceTree="BUILT_PRODUCTS_DIR")
    test_product = obj("testproduct", "PBXFileReference", explicitFileType="wrapper.cfbundle", path="PhotoGENicImportTests.xctest", sourceTree="BUILT_PRODUCTS_DIR")
    products = obj("products", "PBXGroup", children=[app_product, test_product], name="Products", sourceTree="<group>")
    group = obj("main", "PBXGroup", children=[app_group, test_group, products], sourceTree="<group>")
    common = {"IPHONEOS_DEPLOYMENT_TARGET": "16.0", "SDKROOT": "iphoneos", "SWIFT_VERSION": "5.0",
              "CLANG_ENABLE_MODULES": "YES", "TARGETED_DEVICE_FAMILY": "1", "CODE_SIGN_STYLE": "Automatic",
              "SUPPORTED_PLATFORMS": "iphoneos iphonesimulator", "SWIFT_STRICT_CONCURRENCY": "minimal"}
    project_config = config_list("project", common)
    app_config = config_list("app", {"PRODUCT_BUNDLE_IDENTIFIER": "edu.berkeley.photogenic.importprobe",
        "PRODUCT_NAME": "$(TARGET_NAME)", "INFOPLIST_FILE": "PhotoGENicImport/Info.plist",
        "LD_RUNPATH_SEARCH_PATHS": ["$(inherited)", "@executable_path/Frameworks"]})
    test_config = config_list("test", {"PRODUCT_BUNDLE_IDENTIFIER": "edu.berkeley.photogenic.importprobe.tests",
        "PRODUCT_NAME": "$(TARGET_NAME)", "GENERATE_INFOPLIST_FILE": "YES",
        "TEST_HOST": "$(BUILT_PRODUCTS_DIR)/PhotoGENicImport.app/PhotoGENicImport", "BUNDLE_LOADER": "$(TEST_HOST)",
        "LD_RUNPATH_SEARCH_PATHS": ["$(inherited)", "@executable_path/Frameworks", "@loader_path/Frameworks"]})
    def phases(name, builds):
        return [obj(name + "sources", "PBXSourcesBuildPhase", buildActionMask="2147483647", files=builds, runOnlyForDeploymentPostprocessing="0"),
                obj(name + "frameworks", "PBXFrameworksBuildPhase", buildActionMask="2147483647", files=[], runOnlyForDeploymentPostprocessing="0"),
                obj(name + "resources", "PBXResourcesBuildPhase", buildActionMask="2147483647", files=[], runOnlyForDeploymentPostprocessing="0")]
    app = obj("apptarget", "PBXNativeTarget", name="PhotoGENicImport", productName="PhotoGENicImport",
        productReference=app_product, productType="com.apple.product-type.application", buildConfigurationList=app_config,
        buildPhases=phases("app", app_builds), buildRules=[], dependencies=[])
    proxy = obj("proxy", "PBXContainerItemProxy", containerPortal=uid("project"), proxyType="1", remoteGlobalIDString=app, remoteInfo="PhotoGENicImport")
    dependency = obj("dependency", "PBXTargetDependency", target=app, targetProxy=proxy)
    tests = obj("testtarget", "PBXNativeTarget", name="PhotoGENicImportTests", productName="PhotoGENicImportTests",
        productReference=test_product, productType="com.apple.product-type.bundle.unit-test", buildConfigurationList=test_config,
        buildPhases=phases("test", test_builds), buildRules=[], dependencies=[dependency])
    project = obj("project", "PBXProject", attributes={"LastUpgradeCheck": "1600", "BuildIndependentTargetsInParallel": "YES"},
        buildConfigurationList=project_config, compatibilityVersion="Xcode 14.0", developmentRegion="en",
        hasScannedForEncodings="0", knownRegions=["en", "Base"], mainGroup=group, productRefGroup=products,
        projectDirPath="", projectRoot="", targets=[app, tests])
    directory = ROOT / "PhotoGENicImport.xcodeproj"
    directory.mkdir(exist_ok=True)
    data = {"archiveVersion": "1", "classes": {}, "objectVersion": "56", "objects": objects, "rootObject": project}
    (directory / "project.pbxproj").write_text("// !$*UTF8*$!\n" + encode(data) + "\n", encoding="utf-8")
    def reference(target, name, product):
        return f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{target}" BuildableName="{product}" BlueprintName="{name}" ReferencedContainer="container:PhotoGENicImport.xcodeproj"/>'
    appref = reference(app, "PhotoGENicImport", "PhotoGENicImport.app")
    testref = reference(tests, "PhotoGENicImportTests", "PhotoGENicImportTests.xctest")
    schemes = directory / "xcshareddata" / "xcschemes"
    schemes.mkdir(parents=True, exist_ok=True)
    (schemes / "PhotoGENicImport.xcscheme").write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1600" version="1.3">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries>
    <BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{appref}</BuildActionEntry>
  </BuildActionEntries></BuildAction>
  <TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"><Testables><TestableReference skipped="NO">{testref}</TestableReference></Testables></TestAction>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">{appref}</BuildableProductRunnable></LaunchAction>
  <ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugServiceExtension="internal"><BuildableProductRunnable runnableDebuggingMode="0">{appref}</BuildableProductRunnable></ProfileAction>
  <AnalyzeAction buildConfiguration="Debug"/>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
''', encoding="utf-8")
    print(f"Generated {directory} with {len(app_refs)} app source files and {len(test_refs)} test files.")


if __name__ == "__main__":
    main()
