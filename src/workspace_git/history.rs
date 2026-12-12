use super::*;

impl Workspace {
    pub fn history(&self) -> Result<Vec<(String, u64)>> {
        if !self.initialized {
            return Ok(vec![]);
        }
        let log = self.run(
            &["log", "--first-parent", "-50", "--format=%H %ct", REF],
            None,
        )?;
        String::from_utf8(log)
            .map_err(|_| INVALID)?
            .lines()
            .map(|row| {
                let (id, t) = row.split_once(' ').ok_or(INVALID)?;
                Ok((id.to_owned(), t.parse().map_err(|_| INVALID)?))
            })
            .collect()
    }
    pub fn historical(&self, commit: &str) -> Result<Index> {
        if !self.history()?.iter().any(|(id, _)| id == commit) {
            return Err(INVALID.into());
        }
        let state: State =
            serde_json::from_slice(&self.run(&["show", &format!("{commit}:.studio-index")], None)?)
                .map_err(|_| INVALID)?;
        validate(&state.files)?;
        Ok(state.files)
    }
    pub fn historical_bytes(&self, commit: &str, name: &str) -> Result<Vec<u8>> {
        let files = self.historical(commit)?;
        let hash = files.get(name).ok_or(INVALID)?;
        let data = self.run(&["show", &format!("{commit}:{name}")], None)?;
        if data.len() > MAX_FILE || digest(&data) != *hash {
            return Err(INVALID.into());
        }
        Ok(data)
    }
    pub fn current_bytes(&self, name: &str, files: &Index) -> Result<Vec<u8>> {
        self.verified(name, files)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_preview_and_restore() {
        let root = std::env::temp_dir().join(format!(
            "studio-review-{}-{}",
            std::process::id(),
            std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos()
        ));
        let dir = root.join("local");
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("one.txt");
        let mut w = Workspace::open(dir.clone(), root.join("review.git")).unwrap();
        fs::write(&file, b"first").unwrap();
        let old = w.scan().unwrap();
        w.checkpoint(old.clone(), Index::new()).unwrap();
        let rev = &w.history().unwrap()[0].0;
        fs::write(&file, b"second").unwrap();
        let before = w.scan().unwrap();
        w.checkpoint(before.clone(), Index::new()).unwrap();
        assert_eq!(w.history().unwrap().len(), 2);
        let bytes = w.historical_bytes(rev, "one.txt").unwrap();
        assert_eq!(bytes, b"first");
        assert!(w.historical_bytes(rev, "../config").is_err());
        assert!(w.historical("--help").is_err());
        let data = Index::from([("one.txt".to_string(), B64.encode(bytes))]);
        fs::write(&file, b"new edit").unwrap();
        assert!(w.apply(&before, &data, &old, Index::new()).is_err());
        assert_eq!(fs::read(&file).unwrap(), b"new edit");
        w.apply(&w.scan().unwrap(), &data, &old, Index::new())
            .unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"first");
        fs::remove_dir_all(root).unwrap();
    }
}
