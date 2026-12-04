// Types for the one mapshaper call the advisories script makes, since the package ships none
declare module "mapshaper" {
  const mapshaper: {
    // Runs the commands on in-memory files and resolves with the output files by name
    applyCommands(
      commands: string,
      input: Record<string, unknown>,
    ): Promise<Record<string, Buffer>>;
  };
  export default mapshaper;
}
