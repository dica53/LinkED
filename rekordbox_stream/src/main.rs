use beatkeeper::BeatKeeper;
use log::{Logger, ScopedLogger};
use outputmodules::ModuleDefinition;
use std::path::Path;
use std::{fs, rc::Rc};

mod offsets;
use offsets::RekordboxOffsets;

mod outputmodules;

mod beatkeeper;
mod config;
mod log;
mod phrase_classifier;
mod song_follow;

const VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(feature = "dev")]
const LICENSE_SERVER: &str = "localhost:4000";
#[cfg(not(feature = "dev"))]
const LICENSE_SERVER: &str = "3gg.se:4000";

#[cfg(feature = "dev")]
const REPO: &str = "grufkork/rkbx_link/rewrite";
#[cfg(not(feature = "dev"))]
const REPO: &str = "grufkork/rkbx_link/refs/heads/master";

fn main() {
    // Load .env file if present (for license key and other secrets)
    let _ = dotenvy::dotenv();

    let logger = Rc::new(Logger::new(true));

    if let Err(e) = fs::create_dir("./data") {
        match e.kind() {
            std::io::ErrorKind::AlreadyExists => {} // Directory already exists, no problem
            _ => {
                logger.error("App", &format!("Failed to create data directory: {e}"));
                enter_to_exit();
                return;
            }
        }
    }

    let mut config = config::Config::read(ScopedLogger::new(&logger, "Config"));
    let yes_to_all = config.get_or_default("app.yes_to_all", false);

    let logger = Rc::new(Logger::new(config.get_or_default("app.debug", true)));
    config.logger = ScopedLogger::new(&logger, "Config");
    let applogger = ScopedLogger::new(&logger, "App");

    let modules = vec![
        ModuleDefinition::new(
            "link",
            "Ableton Link",
            outputmodules::abletonlink::AbletonLink::create,
        ),
        ModuleDefinition::new("osc", "OSC", outputmodules::osc::Osc::create),
        ModuleDefinition::new("sacn", "sACN", outputmodules::sacn::SACN::create),
        ModuleDefinition::new("wled", "WLED UDP", outputmodules::wled::WledOutput::create),
        ModuleDefinition::new("file", "File", outputmodules::file::File::create),
        ModuleDefinition::new(
            "setlist",
            "Setlist",
            outputmodules::setlist::Setlist::create,
        ),
    ];

    let mut update = config.get_or_default("app.auto_update", true);
    if !Path::new("./data/offsets").exists() {
        applogger.err("No offset file found, updating...");
        update = true;
    }

    let license = config.get_or_default::<String>("app.licensekey", "evaluation".to_string());
    update_routine(
        &license,
        REPO,
        ScopedLogger::new(&logger, "Update"),
        update,
        yes_to_all,
    );

    let offsets =
        match RekordboxOffsets::from_file("./data/offsets", ScopedLogger::new(&logger, "Parser")) {
            Ok(offsets) => offsets,
            Err(e) => {
                applogger.err(&format!("Failed to parse offsets: {e}"));
                applogger.err("Enable debug in config for details");
                enter_to_exit();
                return;
            }
        };

    let mut versions: Vec<String> = offsets.keys().map(|x| x.to_string()).collect();
    versions.sort();
    versions.reverse();

    applogger.info(&format!("Rekordbox versions available: {versions:?}"));

    let selected_version = if let Some(version) = config.get("keeper.rekordbox_version") {
        version
    } else {
        applogger.warn("No version specified in config, using latest version");
        // versions is non-empty here: from_file returned Ok and we checked !is_empty via
        // the sort/reverse above; an empty offsets file would have caused from_file to return
        // an empty map, which would make the version list empty.  Guard defensively.
        match versions.first() {
            Some(v) => v.clone(),
            None => {
                applogger.err("Offset file contains no version entries");
                enter_to_exit();
                return;
            }
        }
    };

    applogger.info(&format!("Targeting Rekordbox version: {selected_version}"));

    let offset = if let Some(offset) = offsets.get(&selected_version) {
        offset
    } else {
        applogger.err(&format!(
            "Offsets for Rekordbox version {selected_version} not available"
        ));
        enter_to_exit();
        return;
    };

    BeatKeeper::start(
        offset.clone(),
        modules,
        config,
        ScopedLogger::new(&logger, "BeatKeeper"),
    );
}

fn update_routine(
    license: &str,
    repo: &str,
    logger: ScopedLogger,
    update_offsets: bool,
    is_yes_to_all: bool,
) {
    logger.info("Checking for updates...");
    // Exe update
    let new_exe_version = match get_git_file_http("version_exe", repo) {
        Ok(version) => version,
        Err(e) => {
            logger.err(&format!(
                "Failed to fetch new executable version from repository: {e}"
            ));
            return;
        }
    };
    let new_exe_version = new_exe_version.trim();

    if new_exe_version == VERSION {
        logger.info(&format!("Program up to date (v{new_exe_version})"));
    } else {
        logger.warn(" ");
        logger.warn(&format!(
            "   !! An executable update available is available: v{new_exe_version} !!"
        ));
        logger.warn("Update the program to get the latest offset updates");
        logger.warn("https://github.com/grufkork/rkbx_link/releases/latest");
        logger.warn("");
        return;
    }

    if !update_offsets {
        logger.info("Auto update disabled, skipping offset update check");
        return;
    }

    // Offset update
    let Ok(new_offset_version) = get_licensed_file("version_offsets", license, &logger) else {
        logger.err("Failed to fetch new offset version");
        return;
    };
    let Ok(new_offset_version) = new_offset_version.trim().parse::<i32>() else {
        logger.err(&format!(
            "Failed to parse new offset version: {new_offset_version}"
        ));
        return;
    };

    let mut update_offsets = false;

    if Path::new("./data/offsets").exists() {
        if Path::new("./data/version_offsets").exists() {
            match fs::read_to_string("./data/version_offsets") {
                Ok(version_offsets) => {
                    if let Ok(version) = version_offsets.trim().parse::<i32>() {
                        if version < new_offset_version {
                            logger.info("Offset update available");
                            update_offsets = true;
                        } else {
                            logger.info(&format!("Offsets up to date (v{new_offset_version})"));
                        }
                    } else {
                        logger.err("Failed to parse version_offsets file");
                        update_offsets = true;
                    }
                }
                Err(e) => {
                    logger.err(&format!("Failed to read version_offsets file: {e}"));
                    update_offsets = true;
                }
            }
        } else {
            logger.warn("Missing version_offsets file");
            update_offsets = true;
        }
    } else {
        logger.warn("Missing offsets file");
        update_offsets = true;
    }

    if update_offsets && y_n("Update offsets?", is_yes_to_all) {
        // Offset update available
        logger.info("Downloading offsets...");
        match get_licensed_file("offsets", license, &logger) {
            Ok(offsets) => {
                if let Err(e) = std::fs::write("./data/offsets", &offsets) {
                    logger.err(&format!("Failed to write offsets file: {e}"));
                    return;
                }
                if let Err(e) =
                    std::fs::write("./data/version_offsets", new_offset_version.to_string())
                {
                    logger.err(&format!("Failed to write version_offsets file: {e}"));
                    return;
                }
                logger.good("Offsets updated");
            }
            Err(e) => {
                logger.err(&format!("Failed to fetch offsets from server: {e}"));
            }
        }
    }
}

fn get_git_file_http(path: &str, repo: &str) -> Result<String, String> {
    let url = format!("https://raw.githubusercontent.com/{repo}/{path}");
    let Ok(res) = reqwest::blocking::get(&url) else {
        return Err(format!("Get error: {}", &url));
    };
    if res.status().is_success() {
        Ok(res.text().map_err(|e| e.to_string())?)
    } else {
        Err(format!("Get error {}: {}", res.status(), &url))
    }
}

fn get_licensed_file(path: &str, license: &str, logger: &ScopedLogger) -> Result<String, String> {
    let url = format!("https://{LICENSE_SERVER}/{path}?license={license}");
    logger.debug(&format!("Fetching: {}", &url));
    // SAFETY: Client::builder().build() can only fail if the TLS backend fails to initialise,
    // which is a fatal misconfiguration — no meaningful recovery is possible and the process
    // should not continue attempting network calls.  This unwrap is intentionally kept rather
    // than propagating an opaque error type through every call site.
    let client = reqwest::blocking::Client::builder()
        .danger_accept_invalid_certs(cfg!(feature = "dev"))
        .build()
        .unwrap();

    let res = match client.get(&url).send() {
        Ok(res) => res,
        Err(e) => return Err(format!("Get error: {e}")),
    };

    logger.debug(&format!("{}: {}", res.status(), &url));

    match res.status() {
        reqwest::StatusCode::UNAUTHORIZED => {
            logger.warn("Evaluation or invalid license. Check your license key and try again.");
            Err("Unauthorized".to_string())
        }
        reqwest::StatusCode::OK => Ok(res.text().map_err(|e| e.to_string())?),
        _ => Err(format!("Get error {}: {}", res.status(), &url)),
    }
}

fn y_n(msg: &str, is_yes_to_all: bool) -> bool {
    if is_yes_to_all {
        return true;
    }

    use std::io::{self, Write};
    let mut input = String::new();
    print!("{msg} (y/n): ");
    // SAFETY: stdout flush and stdin readline failures are non-recoverable in a console app;
    // if the terminal is broken there is nothing meaningful to do other than let the process abort.
    io::stdout().flush().unwrap();
    io::stdin().read_line(&mut input).unwrap();
    matches!(input.trim().to_lowercase().as_str(), "y" | "yes")
}

fn enter_to_exit() {
    use std::io::{self, Write};
    let mut input = String::new();
    print!("Press Enter to exit...");
    // SAFETY: same rationale as y_n — terminal I/O failures are fatal at this point.
    io::stdout().flush().unwrap();
    io::stdin().read_line(&mut input).unwrap();
}

// !cargo r
