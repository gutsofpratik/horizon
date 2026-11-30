package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
)

// One process keeps the upstream accessibility snapshot for this sandbox session.
func init() {
	if len(os.Args) != 2 || os.Args[1] != "horizon-stdio" {
		return
	}

	computer := newService()
	input := bufio.NewScanner(os.Stdin)
	input.Buffer(make([]byte, 4096), 64*1024)
	output := json.NewEncoder(os.Stdout)
	for input.Scan() {
		var call callSpec
		result := textResult("Invalid desktop request", true)
		if json.Unmarshal(input.Bytes(), &call) == nil {
			result = computer.callTool(call.Tool, call.Args)
		}
		if err := output.Encode(result); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
	if err := input.Err(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Exit(0)
}
