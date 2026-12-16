//! Where Claude Code's files live (settings, memory and MCP pages of the docs).

use std::path::{Path, PathBuf};

/// The directories one session reads Claude Code configuration from.
#[derive(Debug, Clone)]
pub struct ClaudeEnv {
    /// The current working directory of the session.
    pub cwd: PathBuf,
    /// The project root where the session started (`CLAUDE_PROJECT_DIR`).
    pub project_dir: PathBuf,
    pub home: PathBuf,
    /// `~/.claude`, or `CLAUDE_CONFIG_DIR`.
    pub config_dir: PathBuf,
    /// `~/.claude.json` (user and local MCP servers).
    pub claude_json: PathBuf,
    /// The managed-policy directory for this OS, when there is one.
    pub managed_dir: Option<PathBuf>,
    /// Optional inclusive upper bound for ancestor directory walks such as
    /// `ancestors_root_first` and `up_to_repo_root`, e.g. sandbox roots or
    /// isolated test fixtures. `OC_CLAUDE_CEILING_DIR` when set in `from_env`.
    pub ancestor_ceiling: Option<PathBuf>,
}

impl ClaudeEnv {
    /// From the process environment, for a session in `cwd`.
    pub fn from_env(cwd: &Path) -> Self {
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("/"));
        let config_override = std::env::var_os("CLAUDE_CONFIG_DIR")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from);
        let config_dir = config_override
            .clone()
            .unwrap_or_else(|| home.join(".claude"));
        let claude_json = match config_override {
            Some(dir) => dir.join(".claude.json"),
            None => home.join(".claude.json"),
        };
        let managed_dir = if let Some(dir) = std::env::var_os("OC_CLAUDE_MANAGED_DIR") {
            Some(PathBuf::from(dir)).filter(|d| !d.as_os_str().is_empty())
        } else if cfg!(target_os = "macos") {
            Some(PathBuf::from("/Library/Application Support/ClaudeCode"))
        } else if cfg!(target_os = "linux") {
            Some(PathBuf::from("/etc/claude-code"))
        } else {
            None
        };
        let mut env = Self::new(cwd, &home, &config_dir, &claude_json, managed_dir);
        env.ancestor_ceiling = std::env::var_os("OC_CLAUDE_CEILING_DIR")
            .filter(|v| !v.is_empty())
            .map(|v| normalize(&PathBuf::from(v)));
        env
    }

    /// Explicit directories (tests, embedders).
    pub fn new(
        cwd: &Path,
        home: &Path,
        config_dir: &Path,
        claude_json: &Path,
        managed_dir: Option<PathBuf>,
    ) -> Self {
        let cwd = normalize(cwd);
        Self {
            project_dir: cwd.clone(),
            cwd,
            home: home.to_path_buf(),
            config_dir: config_dir.to_path_buf(),
            claude_json: claude_json.to_path_buf(),
            managed_dir,
            ancestor_ceiling: None,
        }
    }

    /// Stop ancestor walks (`ancestors_root_first`, `up_to_repo_root`) at `ceiling` (inclusive).
    pub fn with_ancestor_ceiling(mut self, ceiling: impl AsRef<Path>) -> Self {
        self.ancestor_ceiling = Some(normalize(ceiling.as_ref()));
        self
    }

    /// The directories from the filesystem root down to the cwd.
    pub fn ancestors_root_first(&self) -> Vec<PathBuf> {
        let mut dirs: Vec<PathBuf> = Vec::new();
        for dir in self.cwd.ancestors() {
            dirs.push(dir.to_path_buf());
            if self.ancestor_ceiling.as_deref() == Some(dir) {
                break;
            }
        }
        dirs.reverse();
        dirs
    }

    /// The cwd and its parents up to the repository root (the first
    /// directory holding `.git`), or up to the filesystem root outside a repo.
    pub fn up_to_repo_root(&self) -> Vec<PathBuf> {
        let mut out = Vec::new();
        for dir in self.cwd.ancestors() {
            out.push(dir.to_path_buf());
            if dir.join(".git").exists() || self.ancestor_ceiling.as_deref() == Some(dir) {
                break;
            }
        }
        out
    }

    pub fn permission_context(&self) -> oc_permission::claude::PathContext {
        oc_permission::claude::PathContext {
            cwd: self.cwd.clone(),
            home: self.home.clone(),
        }
    }
}

/// Lexical normalization: `.` dropped, `..` pops.
pub fn normalize(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Expand `~` and make `raw` absolute against `base`.
pub fn resolve(raw: &str, base: &Path, home: &Path) -> PathBuf {
    let p = if raw == "~" {
        home.to_path_buf()
    } else if let Some(rest) = raw.strip_prefix("~/") {
        home.join(rest)
    } else if Path::new(raw).is_absolute() {
        PathBuf::from(raw)
    } else {
        base.join(raw)
    };
    normalize(&p)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        (dir, root)
    }

    #[test]
    fn walks_stop_at_the_ceiling_inclusively() {
        let (_dir, root) = fixture();
        let cwd = root.join("repo/src");
        let env = ClaudeEnv::new(
            &cwd,
            &root,
            &root.join(".claude"),
            &root.join(".claude.json"),
            None,
        )
        .with_ancestor_ceiling(&root.join("repo"));
        assert_eq!(
            env.ancestors_root_first(),
            vec![root.join("repo"), cwd.clone()]
        );
        assert_eq!(env.up_to_repo_root(), vec![cwd.clone(), root.join("repo")]);
    }

    #[test]
    fn walks_reach_the_root_without_a_ceiling() {
        let (_dir, root) = fixture();
        let cwd = root.join("repo/src");
        let env = ClaudeEnv::new(
            &cwd,
            &root,
            &root.join(".claude"),
            &root.join(".claude.json"),
            None,
        );
        assert_eq!(env.ancestor_ceiling, None);
        let dirs = env.ancestors_root_first();
        assert_eq!(dirs.first(), Some(&PathBuf::from("/")));
        assert_eq!(dirs.last(), Some(&cwd));
        assert_eq!(dirs.len(), cwd.ancestors().count());
        let up = env.up_to_repo_root();
        assert_eq!(up.first(), Some(&cwd));
        assert!(up.contains(&root.join("repo")));
        assert!(up.contains(&root));
        if cwd.ancestors().all(|d| !d.join(".git").exists()) {
            assert_eq!(up.last(), Some(&PathBuf::from("/")));
            assert_eq!(up.len(), cwd.ancestors().count());
        }
    }
}
